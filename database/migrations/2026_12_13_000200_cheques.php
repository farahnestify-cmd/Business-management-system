<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A payment by cheque: its number, bank, the date it can be cashed, and where it stands. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->string('cheque_no', 60)->nullable();
            $table->string('cheque_bank', 120)->nullable();
            $table->date('cheque_due')->nullable();
            // received (in hand) → deposited → cleared, or bounced
            $table->string('cheque_status', 12)->nullable();
            $table->date('cheque_status_date')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropColumn(['cheque_no', 'cheque_bank', 'cheque_due', 'cheque_status', 'cheque_status_date']);
        });
    }
};
