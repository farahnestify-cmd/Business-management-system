<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The warranty belongs to the offer: how long (empty: the company's default) and from when (empty: the offer's date). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->unsignedSmallInteger('warranty_months')->nullable();
            $table->date('warranty_start')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropColumn(['warranty_months', 'warranty_start']);
        });
    }
};
