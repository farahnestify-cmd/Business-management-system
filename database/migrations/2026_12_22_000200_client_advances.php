<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Money a client paid before its offer, agreement or sales order is in the system. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('client_advances', function (Blueprint $table) {
            $table->id();
            $table->foreignId('client_id')->constrained('clients')->cascadeOnDelete();
            $table->date('date');
            $table->decimal('amount', 12, 2);
            $table->string('method', 30)->default('Cash');
            $table->string('purpose', 30)->nullable();      // Price offer, Agreement, Sales order
            $table->string('note', 500)->nullable();
            $table->string('cheque_no', 60)->nullable();
            $table->string('cheque_bank', 120)->nullable();
            $table->date('cheque_due')->nullable();
            $table->foreignId('transaction_id')->nullable()->constrained('transactions')->nullOnDelete();   // the deal it went to
            $table->unsignedBigInteger('payment_id')->nullable();
            $table->date('applied_on')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('client_advances');
    }
};
