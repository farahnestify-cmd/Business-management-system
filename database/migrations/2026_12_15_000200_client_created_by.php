<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Who added each contact, so an account can be kept to its own clients. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clients', function (Blueprint $table) {
            $table->foreignId('created_by')->nullable()->after('notes')->constrained('users')->nullOnDelete();
        });
        // Contacts added before: whoever wrote their first offer.
        foreach (DB::table('clients')->pluck('id') as $id) {
            $by = DB::table('transactions')->where('client_id', $id)->whereNotNull('created_by')->orderBy('id')->value('created_by');
            if ($by) {
                DB::table('clients')->where('id', $id)->update(['created_by' => $by]);
            }
        }
    }

    public function down(): void
    {
        Schema::table('clients', function (Blueprint $table) {
            $table->dropConstrainedForeignId('created_by');
        });
    }
};
