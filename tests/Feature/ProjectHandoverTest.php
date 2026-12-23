<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Product;
use App\Models\Project;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectHandoverTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_delivered_project_goes_to_handover_once_paid_in_full(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $c = Client::create(['name' => 'Villa', 'type' => 'End User', 'region' => 'West Bank']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $project = Project::create(['name' => 'Villa 12', 'region' => 'West Bank', 'type' => 'Villa', 'client_id' => $c->id]);
        $id = $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'With Programming',
            'date' => '2026-12-23', 'projectId' => $project->id, 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 2, 'unitPrice' => 100]]])->assertCreated()->json('id');
        foreach (['Agreement', 'Invoiced'] as $s) {
            $this->postJson("/api/transactions/$id/advance", ['status' => $s])->assertOk();
        }
        $this->postJson("/api/transactions/$id/deliver")->assertOk();
        $this->assertSame('Delivered', Transaction::find($id)->status);
        $this->assertNull($project->fresh()->work_stage);   // delivered, but money still owed

        $this->postJson("/api/transactions/$id/payments", ['amount' => 150, 'method' => 'Cash'])->assertOk();
        $this->assertNull($project->fresh()->work_stage);
        $this->postJson("/api/transactions/$id/payments", ['amount' => 50, 'method' => 'Cash'])->assertOk();
        $this->assertSame('Handover', $project->fresh()->work_stage);
    }
}
