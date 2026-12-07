<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Product;
use App\Models\Project;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectTest extends TestCase
{
    use RefreshDatabase;

    private function offer(array $extra = []): string
    {
        $c = Client::firstOrCreate(['name' => 'C'], ['type' => 'End User', 'region' => 'West Bank']);
        $p = Product::firstOrCreate(['name' => 'Lock'], ['category' => 'Door Lock', 'stock_on_hand' => 5]);

        return $this->postJson('/api/transactions', $extra + [
            'clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming', 'date' => '2026-11-01',
            'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 100]],
        ])->assertCreated()->json('id');
    }

    public function test_sales_can_add_a_project_and_link_an_offer_both_ways(): void
    {
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $pid = $this->postJson('/api/projects', ['name' => 'Villa Rawabi', 'type' => 'Villa', 'region' => 'West Bank', 'city' => 'Rawabi', 'notes' => 'Gate code 12'])
            ->assertCreated()->json('id');
        $this->postJson('/api/projects', ['name' => 'X', 'type' => 'Castle', 'region' => 'West Bank'])->assertStatus(422);

        // An offer made for the project carries it.
        $tid = $this->offer(['projectId' => (int) $pid]);
        $this->assertSame($pid, $this->getJson('/api/bootstrap')->json('transactions.0.projectId'));
        $this->assertSame('Villa Rawabi', $this->getJson('/api/bootstrap')->json('projects.0.name'));

        // Unlink from the offer side, link again.
        $this->postJson("/api/transactions/$tid/project", ['projectId' => null])->assertOk();
        $this->assertNull(Transaction::find($tid)->project_id);
        $this->postJson("/api/transactions/$tid/project", ['projectId' => (int) $pid])->assertOk();
        $this->assertSame((int) $pid, Transaction::find($tid)->project_id);

        // A new version of the offer stays in the project.
        $c = Client::first();
        $p = Product::first();
        $v2 = $this->postJson("/api/transactions/$tid/revise", [
            'clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming', 'date' => '2026-11-02',
            'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 2, 'unitPrice' => 100]],
        ])->assertCreated()->json('id');
        $this->assertSame((int) $pid, Transaction::find($v2)->project_id);

        // Unlinking any version unlinks all of them.
        $this->postJson("/api/transactions/$v2/project", ['projectId' => null])->assertOk();
        $this->assertSame(0, Transaction::whereNotNull('project_id')->count());
    }

    public function test_a_project_made_from_an_offer_is_linked_to_it(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $tid = $this->offer();
        $pid = $this->postJson('/api/projects', ['name' => 'Shop Jenin', 'type' => 'Shop', 'region' => '48 Region', 'offerId' => (int) $tid])
            ->assertCreated()->json('id');
        $this->assertSame((int) $pid, Transaction::find($tid)->project_id);

        // Deleting the project frees the offer; restoring it from the bin links it again.
        $this->deleteJson("/api/projects/$pid")->assertOk();
        $this->assertNull(Transaction::find($tid)->project_id);
        $bin = $this->getJson('/api/bootstrap')->json('trash.0.id');
        $this->postJson("/api/deleted/$bin/restore")->assertOk();
        $this->assertSame('Shop Jenin', Project::find($pid)->name);
        $this->assertSame((int) $pid, Transaction::find($tid)->project_id);

        // And it can be undone from the top bar like everything else.
        $this->putJson("/api/projects/$pid", ['name' => 'Shop Nazareth'])->assertOk();
        $this->postJson('/api/history/undo')->assertOk()->assertJsonPath('message', 'Undone: Edit project');
        $this->assertSame('Shop Jenin', Project::find($pid)->name);
    }
}
