<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * A table's column names, read from an empty SELECT rather than information_schema.
 * XAMPP's MariaDB 10.4 crashes (access violation) on Laravel's information_schema.columns
 * query, so the schema builder's column lookups are not used at run time.
 */
class TableColumns
{
    private static array $seen = [];

    /** @return string[] */
    public static function of(string $table): array
    {
        if (! isset(self::$seen[$table])) {
            $grammar = DB::getQueryGrammar();
            $stmt = DB::getPdo()->query('SELECT * FROM '.$grammar->wrapTable($table).' LIMIT 0');
            $names = [];
            for ($i = 0; $i < $stmt->columnCount(); $i++) {
                $names[] = $stmt->getColumnMeta($i)['name'];
            }
            $stmt->closeCursor();
            self::$seen[$table] = $names;
        }

        return self::$seen[$table];
    }
}
