<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** The order products, bases and covers are listed in, as the owner arranges them. */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['products' => ['name'], 'bases' => ['line', 'name'], 'covers' => ['line', 'name']] as $table => $order) {
            Schema::table($table, function (Blueprint $t) {
                $t->unsignedInteger('position')->default(0);
            });
            // Start from the order they are shown in today.
            $q = DB::table($table);
            foreach ($order as $col) {
                $q->orderBy($col);
            }
            foreach ($q->orderBy('id')->pluck('id') as $i => $id) {
                DB::table($table)->where('id', $id)->update(['position' => $i + 1]);
            }
        }
    }

    public function down(): void
    {
        foreach (['products', 'bases', 'covers'] as $table) {
            Schema::table($table, function (Blueprint $t) {
                $t->dropColumn('position');
            });
        }
    }
};
