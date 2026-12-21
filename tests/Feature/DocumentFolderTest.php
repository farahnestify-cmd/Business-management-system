<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\CompanySetting;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DocumentFolderTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_downloaded_document_is_kept_in_the_clients_folder(): void
    {
        $dir = sys_get_temp_dir().'/nestify-docs-'.uniqid();
        $owner = User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']);
        $this->actingAs($owner);
        $this->putJson('/api/documents/folder', ['folder' => $dir])->assertOk()->assertJsonPath('folder', $dir);
        $this->assertSame($dir, CompanySetting::current()->documents_folder);

        $c = Client::create(['name' => 'Rami: Haddad', 'type' => 'End User', 'region' => 'West Bank']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $id = $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'With Programming',
            'date' => '2026-12-21', 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 100]]])->json('id');

        $pdf = 'data:application/pdf;base64,'.base64_encode("%PDF-1.4\n%test");
        $this->postJson('/api/documents', ['transactionId' => (int) $id, 'fileName' => 'Mr. Rami Haddad -NEST-2612WD01.pdf', 'pdf' => $pdf])->assertOk();
        $this->assertFileExists($dir.'/Rami Haddad/Mr. Rami Haddad -NEST-2612WD01.pdf');
        // A file name cannot climb out of the folder, and only a PDF is kept.
        $this->postJson('/api/documents', ['transactionId' => (int) $id, 'fileName' => '../../evil.pdf', 'pdf' => $pdf])->assertOk();
        $this->assertFileExists($dir.'/Rami Haddad/evil.pdf');
        $this->postJson('/api/documents', ['transactionId' => (int) $id, 'fileName' => 'x.pdf', 'pdf' => base64_encode('<html>')])->assertStatus(422);

        // Only the owner chooses the folder.
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $this->putJson('/api/documents/folder', ['folder' => '/tmp'])->assertForbidden();
        $this->postJson('/api/documents', ['transactionId' => (int) $id, 'fileName' => 'Agreement.pdf', 'pdf' => $pdf])->assertOk();

        array_map('unlink', glob($dir.'/Rami Haddad/*'));
        rmdir($dir.'/Rami Haddad');
        rmdir($dir);
    }
}
