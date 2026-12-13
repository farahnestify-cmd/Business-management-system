<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Covers are kept blank and printed with the client's icons outside. A deal's
 * print list follows each batch: to print, at the printer, printed, with the
 * client (or reprinted, the old ones wasted). Ready printed covers (fixed
 * designs) are covers with a design.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('covers', function (Blueprint $table) {
            $table->string('design', 160)->nullable();   // empty: a blank cover
        });
        Schema::table('transaction_items', function (Blueprint $table) {
            // Covers for this line already taken from stock by printing (or from the printed stock),
            // and how many of those went out with a delivery: delivery does not take them again.
            $table->unsignedInteger('cover_prepared')->default(0);
            $table->unsignedInteger('cover_prepared_used')->default(0);
        });
        Schema::table('deliveries', function (Blueprint $table) {
            $table->unsignedInteger('cover_qty')->nullable();   // covers this delivery took from the shelf
        });
        Schema::create('print_jobs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('transaction_id')->constrained('transactions')->cascadeOnDelete();
            $table->unsignedBigInteger('transaction_item_id')->nullable();
            $table->unsignedBigInteger('cover_id')->nullable();         // the blank cover: type and colour
            $table->unsignedBigInteger('ready_cover_id')->nullable();   // taken from the printed stock instead
            $table->unsignedInteger('qty');
            $table->string('item_name')->nullable();                    // the base: 1 gang, 2 gang…
            $table->string('room', 120)->nullable();
            $table->text('note')->nullable();                           // the icons, and any difference
            $table->string('status', 20)->default('to_print');          // to_print, at_printer, printed, delivered, wasted
            $table->unsignedBigInteger('reprint_of')->nullable();
            $table->string('reprint_reason', 500)->nullable();
            $table->date('sent_on')->nullable();
            $table->date('printed_on')->nullable();
            $table->date('delivered_on')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('print_jobs');
        Schema::table('deliveries', fn (Blueprint $t) => $t->dropColumn('cover_qty'));
        Schema::table('transaction_items', fn (Blueprint $t) => $t->dropColumn(['cover_prepared', 'cover_prepared_used']));
        Schema::table('covers', fn (Blueprint $t) => $t->dropColumn('design'));
    }
};
