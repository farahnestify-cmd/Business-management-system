<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** The wording printed on the warranty certificate. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->text('terms_warranty')->nullable();
        });
        DB::table('company_settings')->update(['terms_warranty' => \App\Models\CompanySetting::WARRANTY_TERMS]);
    }

    public function down(): void
    {
        Schema::table('company_settings', fn (Blueprint $table) => $table->dropColumn('terms_warranty'));
    }
};
