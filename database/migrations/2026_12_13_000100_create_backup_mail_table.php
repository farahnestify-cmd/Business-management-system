<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Where automatic backups are emailed, and the mail server they go through.
 * Kept out of the backup itself (it holds the mail password, encrypted).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('backup_mail', function (Blueprint $table) {
            $table->id();
            $table->boolean('enabled')->default(true);
            $table->string('recipient')->default('support@nestify.ps');
            $table->string('host')->nullable();
            $table->unsignedSmallInteger('port')->default(465);
            $table->string('security', 10)->default('ssl');   // ssl (465) or tls (587)
            $table->string('username')->nullable();
            $table->text('password')->nullable();               // encrypted
            $table->string('from_address')->nullable();
            $table->string('last_sent_name')->nullable();
            $table->timestamp('last_sent_at')->nullable();
            $table->text('last_error')->nullable();
            $table->timestamp('last_error_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('backup_mail');
    }
};
