<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** The "at the printer" step is gone: lines already there count as printed (their covers already left the shelf). */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('print_jobs')->where('status', 'at_printer')->update(['status' => 'printed', 'printed_on' => DB::raw('COALESCE(printed_on, sent_on)')]);
    }

    public function down(): void
    {
    }
};
