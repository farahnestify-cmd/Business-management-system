<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Warranty: how long what is delivered is covered (the company's default, or an
 * item's own), and service requests for clients who call with a problem.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->unsignedSmallInteger('warranty_months')->default(36);
        });
        foreach (['products', 'bases'] as $t) {
            Schema::table($t, function (Blueprint $table) {
                // Empty: the company's default. 0: no warranty.
                $table->unsignedSmallInteger('warranty_months')->nullable();
            });
        }
        Schema::create('service_requests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->constrained('transactions')->nullOnDelete();
            $table->foreignId('delivery_id')->nullable()->constrained('deliveries')->nullOnDelete();
            $table->string('item_name')->nullable();
            $table->text('issue');
            $table->string('status', 20)->default('open');      // open, in_progress, done
            $table->boolean('in_warranty')->nullable();
            $table->string('technician', 120)->nullable();
            $table->text('resolution')->nullable();
            $table->date('opened_on');
            $table->date('closed_on')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('service_requests');
        foreach (['products', 'bases'] as $t) {
            Schema::table($t, fn (Blueprint $table) => $table->dropColumn('warranty_months'));
        }
        Schema::table('company_settings', fn (Blueprint $table) => $table->dropColumn('warranty_months'));
    }
};
