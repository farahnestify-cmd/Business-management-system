<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Who made each project, so an account can be kept to its own projects. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->foreignId('created_by')->nullable()->after('notes')->constrained('users')->nullOnDelete();
        });
        // Projects made before: whoever wrote the first offer linked to them.
        foreach (DB::table('projects')->pluck('id') as $id) {
            $by = DB::table('transactions')->where('project_id', $id)->whereNotNull('created_by')->orderBy('id')->value('created_by');
            if ($by) {
                DB::table('projects')->where('id', $id)->update(['created_by' => $by]);
            }
        }
    }

    public function down(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->dropConstrainedForeignId('created_by');
        });
    }
};
