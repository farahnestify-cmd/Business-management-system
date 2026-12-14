<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The steps are now: list (on the deal's print list, icons being written) → to_print (sent
 * to be printed: the blank covers leave the shelf) → printed → delivered, or wasted by a reprint.
 * What was "to print" before is the list now.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('print_jobs')->where('status', 'to_print')->update(['status' => 'list']);
    }

    public function down(): void
    {
        DB::table('print_jobs')->where('status', 'to_print')->update(['status' => 'printed']);
        DB::table('print_jobs')->where('status', 'list')->update(['status' => 'to_print']);
    }
};
