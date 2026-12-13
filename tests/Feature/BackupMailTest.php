<?php

namespace Tests\Feature;

use App\Models\BackupMail;
use App\Models\Client;
use App\Models\User;
use App\Support\Backups;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class BackupMailTest extends TestCase
{
    use RefreshDatabase;

    private function owner(): User
    {
        return User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']);
    }

    public function test_the_mail_settings_keep_the_password_to_themselves(): void
    {
        $this->actingAs($this->owner());
        $this->assertSame('support@nestify.ps', $this->getJson('/api/backups')->json('mail.recipient'));

        $this->putJson('/api/backups/mail', ['enabled' => true, 'recipient' => 'support@nestify.ps', 'host' => 'mail.example.test',
            'port' => 465, 'security' => 'ssl', 'username' => 'backups@nestify.ps', 'password' => 'p4ss'])
            ->assertOk()->assertJsonPath('mail.hasPassword', true)->assertJsonMissingPath('mail.password');
        $this->assertSame('p4ss', BackupMail::current()->password);
        $this->assertStringNotContainsString('p4ss', (string) \DB::table('backup_mail')->value('password')); // kept encrypted

        // Saving again without a password keeps the one there is.
        $this->putJson('/api/backups/mail', ['enabled' => true, 'recipient' => 'support@nestify.ps', 'host' => 'mail.example.test',
            'port' => 587, 'security' => 'tls', 'username' => 'backups@nestify.ps', 'password' => ''])->assertOk();
        $this->assertSame('p4ss', BackupMail::current()->password);

        // Only the owner.
        $this->actingAs(User::create(['name' => 'A', 'email' => 'a@example.com', 'password' => 'secret123', 'role' => 'admin']));
        $this->putJson('/api/backups/mail', ['enabled' => true, 'recipient' => 'x@example.com', 'port' => 465, 'security' => 'ssl'])->assertForbidden();
    }

    public function test_a_mail_server_that_cannot_be_reached_says_so_and_is_not_tried_again_at_once(): void
    {
        $this->actingAs($this->owner());
        BackupMail::current()->update(['host' => '127.0.0.1', 'port' => 1, 'security' => 'tls', 'username' => 'u@nestify.ps', 'password' => 'x']);

        $res = $this->postJson('/api/backups/mail/send')->assertStatus(422);
        $this->assertStringContainsString('Could not reach the mail server', $res->json('message'));
        $this->assertNotNull(BackupMail::current()->last_error);

        // A new automatic backup waits for the browser to ask, but not within the hour after a failure.
        Backups::save('auto');
        $this->assertFalse($this->getJson('/api/bootstrap')->json('backupMailPending'));
        BackupMail::current()->update(['last_error_at' => now()->subHours(2)]);
        $this->assertTrue($this->getJson('/api/bootstrap')->json('backupMailPending'));
    }

    public function test_an_emailed_compressed_backup_can_be_restored_as_it_is(): void
    {
        $this->actingAs($this->owner());
        Client::create(['name' => 'Kept', 'type' => 'End User', 'region' => 'West Bank']);
        $name = Backups::save('manual');
        $gz = gzencode(Storage::disk('local')->get('backups/'.$name), 9);
        Client::query()->delete();

        $file = UploadedFile::fake()->createWithContent($name.'.gz', $gz);
        $this->post('/api/restore', ['file' => $file], ['Accept' => 'application/json'])->assertOk();
        $this->assertSame(['Kept'], Client::pluck('name')->all());
    }
}
