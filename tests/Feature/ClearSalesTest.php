<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Product;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ClearSalesTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_owner_can_start_sales_from_scratch_after_a_backup(): void
    {
        $owner = User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']);
        $this->actingAs($owner);
        $c = Client::create(['name' => 'Rami', 'type' => 'End User', 'region' => 'West Bank']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $project = Project::create(['name' => 'Villa', 'region' => 'West Bank', 'client_id' => $c->id]);
        $id = $this->postJson('/api/transactions', ['clientId' => $c->id, 'projectId' => $project->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'With Programming',
            'date' => '2026-12-21', 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 2, 'unitPrice' => 100]]])->assertCreated()->json('id');
        $this->assertSame(1, DB::table('transactions')->count());

        // Only with DELETE typed, and only the owner.
        $this->postJson('/api/sales/clear', ['confirm' => 'yes'])->assertStatus(422);
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $this->postJson('/api/sales/clear', ['confirm' => 'DELETE'])->assertForbidden();
        $this->actingAs($owner);

        $res = $this->postJson('/api/sales/clear', ['confirm' => 'DELETE'])->assertOk();
        $this->assertSame(1, $res->json('offers'));
        $this->assertMatchesRegularExpression('/^nestify-manual-/', $res->json('backup'));
        foreach (['transactions', 'transaction_items', 'payments', 'payment_milestones', 'deliveries', 'print_jobs', 'projects', 'client_advances', 'history_entries'] as $t) {
            $this->assertSame(0, DB::table($t)->count(), $t);
        }
        // Clients and stock stay.
        $this->assertSame(1, Client::count());
        $this->assertSame(5, (int) Product::find($p->id)->stock_on_hand);

        // The next offer starts the monthly counter again.
        $ref = $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'With Programming',
            'date' => '2026-12-21', 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 100]]])->assertCreated()->json('refNo');
        $this->assertStringEndsWith('01', (string) $ref);
        $this->assertNotNull($id);
    }
}
