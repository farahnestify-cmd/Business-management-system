<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Covers now leave the shelf when they are printed, no longer when they are sent to print.
 * Lines already sent but not printed had their covers taken then: they go back on the shelf
 * (held for the job), and will leave it when marked printed.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('print_jobs')->where('status', 'to_print')->get() as $job) {
            if ($job->cover_id) {
                DB::table('covers')->where('id', $job->cover_id)->increment('stock_on_hand', $job->qty);
            }
            if ($job->transaction_item_id) {
                DB::table('transaction_items')->where('id', $job->transaction_item_id)
                    ->update(['cover_prepared' => DB::raw('CASE WHEN cover_prepared > '.(int) $job->qty.' THEN cover_prepared - '.(int) $job->qty.' ELSE 0 END')]);
            }
        }
    }

    public function down(): void
    {
        foreach (DB::table('print_jobs')->where('status', 'to_print')->get() as $job) {
            if ($job->cover_id) {
                DB::table('covers')->where('id', $job->cover_id)->decrement('stock_on_hand', $job->qty);
            }
            if ($job->transaction_item_id) {
                DB::table('transaction_items')->where('id', $job->transaction_item_id)->increment('cover_prepared', $job->qty);
            }
        }
    }
};
