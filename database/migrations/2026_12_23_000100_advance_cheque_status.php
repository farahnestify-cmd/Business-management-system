<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* A cheque kept on a client's account is in the cheque book too: in hand or deposited. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('client_advances', function (Blueprint $table) {
            $table->string('cheque_status', 20)->nullable()->after('cheque_due');
        });
    }

    public function down(): void
    {
        Schema::table('client_advances', function (Blueprint $table) {
            $table->dropColumn('cheque_status');
        });
    }
};
