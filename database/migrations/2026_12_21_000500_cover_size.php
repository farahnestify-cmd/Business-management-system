<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Each colour comes in the frame sizes of the bases (120, 147): a cover fits the bases of its size. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('covers', function (Blueprint $table) {
            $table->string('size', 20)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('covers', function (Blueprint $table) {
            $table->dropColumn('size');
        });
    }
};
