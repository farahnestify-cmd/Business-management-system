<?php

use App\Models\Project;
use Illuminate\Database\Migrations\Migration;

/* Projects already delivered and paid in full move to Handover. */
return new class extends Migration
{
    public function up(): void
    {
        Project::query()->pluck('id')->each(fn ($id) => Project::syncHandover($id));
    }

    public function down(): void {}
};
