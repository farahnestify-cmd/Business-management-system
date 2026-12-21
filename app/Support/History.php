<?php

namespace App\Support;

use App\Models\HistoryEntry;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * Undo and redo for everything a person changes in the system.
 *
 * While a change request runs, every row it touches is noted with how it looked
 * before (through model events, plus the rows a database cascade takes along with
 * a deleted one). When the request succeeds, the rows are read again as they are
 * now, and the before/after pairs are kept as one step of that person's history.
 * Undo puts the "before" rows back; redo puts the "after" rows back. A step is only
 * undone or redone when its rows are still exactly as it left them, so nobody's
 * later work is ever overwritten.
 */
class History
{
    /** Recording is on only inside a change request (see RecordHistory). */
    public static bool $on = false;

    /** @var array<string, array{table: string, id: int|string, before: ?array}> */
    private static array $touched = [];

    /** Steps kept per person. */
    private const KEEP = 50;

    /** Tables that are not the business's data, or that undo must never touch. */
    private const SKIP = ['users', 'backup_mail', 'history_entries', 'sessions', 'cache', 'cache_locks', 'jobs', 'job_batches',
        'failed_jobs', 'password_reset_tokens', 'migrations'];

    private static ?array $foreignKeys = null;

    public static function begin(): void
    {
        self::$on = true;
        self::$touched = [];
    }

    /** Called from model events: the first time a row is touched, its "before" is kept. */
    public static function note(Model $model, string $event): void
    {
        if (! self::$on) {
            return;
        }
        $table = $model->getTable();
        $id = $model->getKey();
        if ($id === null || in_array($table, self::SKIP, true)) {
            return;
        }
        $key = $table.':'.$id;
        if (! isset(self::$touched[$key])) {
            self::$touched[$key] = ['table' => $table, 'id' => $id, 'before' => $event === 'created' ? null : $model->getRawOriginal()];
        }
        // A delete takes rows in other tables with it (cascade or set null) without any model event.
        if ($event === 'deleting') {
            self::noteDependants($table, $id, 0);
        }
    }

    /** A row written straight to the database (not through a model) that did not exist before. */
    public static function noteCreated(string $table, $id): void
    {
        if (self::$on && ! in_array($table, self::SKIP, true) && ! isset(self::$touched[$table.':'.$id])) {
            self::$touched[$table.':'.$id] = ['table' => $table, 'id' => $id, 'before' => null];
        }
    }

    private static function noteDependants(string $table, $id, int $depth): void
    {
        if ($depth > 3) {
            return;
        }
        foreach (self::foreignKeysTo($table) as [$child, $column]) {
            foreach (DB::table($child)->where($column, $id)->get() as $row) {
                $row = (array) $row;
                $key = $child.':'.$row['id'];
                if (! isset(self::$touched[$key])) {
                    self::$touched[$key] = ['table' => $child, 'id' => $row['id'], 'before' => $row];
                    self::noteDependants($child, $row['id'], $depth + 1);
                }
            }
        }
    }

    /** Where the map of foreign keys is kept between requests (rebuilt after migrations). */
    private const FK_FILE = 'history/foreign-keys.json';

    /** Forget the stored map of foreign keys (after migrations change the tables). */
    public static function forgetForeignKeys(): void
    {
        self::$foreignKeys = null;
        Storage::disk('local')->delete(self::FK_FILE);
    }

    /** @return array<int, array{0: string, 1: string}> [child table, column] pairs pointing at $table */
    private static function foreignKeysTo(string $table): array
    {
        if (self::$foreignKeys === null && ! app()->runningUnitTests() && Storage::disk('local')->exists(self::FK_FILE)) {
            $kept = json_decode((string) Storage::disk('local')->get(self::FK_FILE), true);
            self::$foreignKeys = is_array($kept) ? $kept : null;
        }
        if (self::$foreignKeys === null) {
            self::$foreignKeys = [];
            foreach (Schema::getTableListing() as $t) {
                $t = str_contains($t, '.') ? substr($t, strrpos($t, '.') + 1) : $t;
                if (in_array($t, self::SKIP, true)) {
                    continue;
                }
                foreach (Schema::getForeignKeys($t) as $fk) {
                    $parent = $fk['foreign_table'];
                    $parent = str_contains($parent, '.') ? substr($parent, strrpos($parent, '.') + 1) : $parent;
                    if (count($fk['columns']) === 1 && in_array('id', TableColumns::of($t), true)) {
                        self::$foreignKeys[$parent][] = [$t, $fk['columns'][0]];
                    }
                }
            }
            if (! app()->runningUnitTests()) {
                Storage::disk('local')->put(self::FK_FILE, json_encode(self::$foreignKeys));
            }
        }

        return self::$foreignKeys[$table] ?? [];
    }

    /** At the end of a successful change request: keep what changed as one step. */
    public static function commit(int $userId, string $label): void
    {
        self::$on = false;
        $changes = [];
        foreach (self::$touched as $t) {
            $after = DB::table($t['table'])->where('id', $t['id'])->first();
            $after = $after ? (array) $after : null;
            if ($after == $t['before']) {
                continue;
            }
            // A row that was edited keeps only the columns that changed (a picture
            // that stayed the same is not copied into every step).
            if ($after !== null && $t['before'] !== null) {
                $cols = array_keys(array_filter($after, fn ($v, $k) => ! array_key_exists($k, $t['before']) || $t['before'][$k] != $v, ARRAY_FILTER_USE_BOTH));
                $t['before'] = array_intersect_key($t['before'], array_flip($cols));
                $after = array_intersect_key($after, array_flip($cols));
                $t['partial'] = true;
            }
            $changes[] = $t + ['after' => $after];
        }
        self::$touched = [];
        if (! $changes) {
            return;
        }

        // A new action ends what could still be redone.
        foreach (HistoryEntry::where('user_id', $userId)->where('state', 'undone')->get() as $old) {
            self::forget($old);
        }
        $entry = HistoryEntry::create(['user_id' => $userId, 'label' => $label, 'state' => 'done']);
        Storage::disk('local')->put(self::path($entry), json_encode($changes, JSON_UNESCAPED_UNICODE));

        foreach (HistoryEntry::where('user_id', $userId)->orderByDesc('id')->skip(self::KEEP)->take(1000)->get() as $old) {
            self::forget($old);
        }
    }

    public static function abort(): void
    {
        self::$on = false;
        self::$touched = [];
    }

    public static function nextUndo(int $userId): ?HistoryEntry
    {
        return HistoryEntry::where('user_id', $userId)->where('state', 'done')->orderByDesc('id')->first();
    }

    public static function nextRedo(int $userId): ?HistoryEntry
    {
        return HistoryEntry::where('user_id', $userId)->where('state', 'undone')->orderBy('id')->first();
    }

    /** Undo ($back = true) or redo a step. Throws when its rows have changed since. */
    public static function apply(HistoryEntry $entry, bool $back): void
    {
        $changes = json_decode((string) Storage::disk('local')->get(self::path($entry)), true);
        if (! is_array($changes)) {
            throw new RuntimeException('The record of this step is missing, so it cannot be '.($back ? 'undone' : 'redone').'.');
        }
        [$from, $to] = $back ? ['after', 'before'] : ['before', 'after'];

        Schema::disableForeignKeyConstraints();
        try {
            DB::transaction(function () use ($changes, $from, $to, $back) {
                foreach ($changes as $c) {
                    $now = DB::table($c['table'])->where('id', $c['id'])->lockForUpdate()->first();
                    $now = $now ? (array) $now : null;
                    // An edited row is compared on the columns the step changed.
                    if (! empty($c['partial']) && $now !== null) {
                        $now = array_intersect_key($now, $c[$from]);
                    }
                    if ($now != $c[$from]) {
                        throw new RuntimeException('This was changed again since (by you or someone else), so it cannot be '.($back ? 'undone' : 'redone').' without losing that change.');
                    }
                }
                // Rows come back parents first, change in place, then go away children first.
                foreach ($changes as $c) {
                    if ($c[$from] === null) {
                        self::insert($c['table'], $c[$to]);
                    }
                }
                foreach ($changes as $c) {
                    if ($c[$from] !== null && $c[$to] !== null) {
                        self::update($c['table'], $c['id'], $c[$to]);
                    }
                }
                foreach (array_reverse($changes) as $c) {
                    if ($c[$to] === null) {
                        DB::table($c['table'])->where('id', $c['id'])->delete();
                    }
                }
            });
        } finally {
            Schema::enableForeignKeyConstraints();
        }
        $entry->update(['state' => $back ? 'undone' : 'done']);
    }

    private static function insert(string $table, array $row): void
    {
        [$row, $big] = BigValues::split($row);
        DB::table($table)->insert($row);
        foreach ($big as $col => $value) {
            BigValues::write($table, (int) $row['id'], $col, $value);
        }
    }

    private static function update(string $table, $id, array $row): void
    {
        [$row, $big] = BigValues::split($row);
        DB::table($table)->where('id', $id)->update($row);
        foreach ($big as $col => $value) {
            BigValues::write($table, (int) $id, $col, $value);
        }
    }

    private static function forget(HistoryEntry $entry): void
    {
        Storage::disk('local')->delete(self::path($entry));
        $entry->delete();
    }

    private static function path(HistoryEntry $entry): string
    {
        return 'history/'.$entry->id.'.json';
    }
}
