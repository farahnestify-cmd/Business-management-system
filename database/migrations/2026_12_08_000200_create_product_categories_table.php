<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Product categories, kept by the owner instead of a fixed list. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_categories', function (Blueprint $table) {
            $table->id();
            $table->string('name', 40)->unique();
            $table->timestamps();
        });
        // The list there was, plus any category a product already has.
        $names = collect(['Door Lock', 'Switch', 'KNX Component', 'DNAKE', 'Accessory', 'Other'])
            ->merge(DB::table('products')->whereNotNull('category')->distinct()->pluck('category'))
            ->map(fn ($n) => trim((string) $n))->filter()->unique(fn ($n) => mb_strtolower($n));
        foreach ($names as $name) {
            DB::table('product_categories')->insert(['name' => $name, 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('product_categories');
    }
};
