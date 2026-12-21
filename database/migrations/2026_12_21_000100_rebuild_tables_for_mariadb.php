<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * MariaDB 10.4 (XAMPP's MySQL) adds a column "instantly": old rows keep their old
 * layout and are converted when changed. Its code for that crashes the server on
 * some updates (editing an offer written before a column was added). Rebuilding
 * each table writes every row in the ordinary layout; nothing in it changes.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() !== 'mysql' && DB::getDriverName() !== 'mariadb') {
            return;
        }
        $db = DB::getDatabaseName();
        $tables = DB::select("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? AND engine = 'InnoDB'", [$db]);
        foreach ($tables as $row) {
            DB::statement('ALTER TABLE `'.str_replace('`', '``', $row->t).'` FORCE');
        }
    }

    public function down(): void
    {
        // Nothing to undo: the tables hold the same rows.
    }
};
