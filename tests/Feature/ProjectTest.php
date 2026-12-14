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

    public function test_after_delivery_the_project_moves_through_its_own_stages(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $tid = $this->offer();
        $pid = $this->postJson('/api/projects', ['name' => 'Villa', 'type' => 'Villa', 'region' => 'West Bank', 'offerId' => (int) $tid])->json('id');

        // Not before the offer is delivered.
        $this->putJson("/api/projects/$pid", ['workStage' => 'Installation'])->assertStatus(422);
        foreach (['Agreement', 'Invoiced'] as $s) {
            $this->postJson("/api/transactions/$tid/advance", ['status' => $s])->assertOk();
        }
        $this->postJson("/api/transactions/$tid/deliver")->assertOk();

        foreach (['Installation', 'Programming', 'Support', 'Handover'] as $stage) {
            $this->putJson("/api/projects/$pid", ['workStage' => $stage])->assertOk();
            $this->assertSame($stage, Project::find($pid)->work_stage);
        }
        $this->assertNotNull($this->getJson('/api/bootstrap')->json('projects.0.workStageDate'));
        $this->putJson("/api/projects/$pid", ['workStage' => 'Painting'])->assertStatus(422);
        // Editing other details keeps the stage.
        $this->putJson("/api/projects/$pid", ['name' => 'Villa 2'])->assertOk();
        $this->assertSame('Handover', Project::find($pid)->work_stage);
        $this->putJson("/api/projects/$pid", ['workStage' => null])->assertOk();
        $this->assertNull(Project::find($pid)->work_stage);
    }

    public function test_an_account_can_be_kept_to_the_projects_it_made(): void
    {
        $owner = User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']);
        $sam = User::create(['name' => 'Sam', 'email' => 'sam@example.com', 'password' => 'secret123', 'role' => 'staff',
            'permissions' => \App\Support\Permissions::clean(['projects' => 2, 'own' => ['projects', 'nonsense']])]);
        $this->assertSame(['projects'], \App\Support\Permissions::own($sam));

        $this->actingAs($owner);
        $theirs = $this->postJson('/api/projects', ['name' => 'Owner villa', 'type' => 'Villa', 'region' => 'West Bank'])->assertCreated()->json('id');
        $offer = $this->offer(['projectId' => (int) $theirs]);

        $this->actingAs($sam);
        $mine = $this->postJson('/api/projects', ['name' => 'Sam flat', 'type' => 'Apartment', 'region' => 'West Bank'])->assertCreated()->json('id');
        $this->assertSame(['Sam flat'], array_column($this->getJson('/api/bootstrap')->json('projects'), 'name'));
        $this->putJson("/api/projects/$mine", ['notes' => 'ok'])->assertOk();
        $this->putJson("/api/projects/$theirs", ['notes' => 'no'])->assertForbidden();
        $this->deleteJson("/api/projects/$theirs")->assertForbidden();
        $this->postJson("/api/transactions/$offer/project", ['projectId' => (int) $mine])->assertForbidden();   // off someone else's project
        // Nor can an offer be written for someone else's project.
        $c = Client::first();
        $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming',
            'date' => '2026-11-01', 'projectId' => (int) $theirs, 'lines' => []])->assertForbidden();
    }

    public function test_an_account_can_be_kept_to_the_offers_and_contacts_it_made(): void
    {
        $owner = User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']);
        $sam = User::create(['name' => 'Sam', 'email' => 'sam@example.com', 'password' => 'secret123', 'role' => 'staff',
            'permissions' => \App\Support\Permissions::clean(['sales' => 2, 'contacts' => 2, 'own' => ['sales', 'contacts']])]);

        $this->actingAs($owner);
        $theirOffer = $this->offer();   // made with client "C", added by nobody in particular
        $theirClient = Client::first()->id;

        $this->actingAs($sam);
        $mine = $this->postJson('/api/clients', ['name' => 'Sam client', 'type' => 'End User', 'region' => 'West Bank'])->assertCreated()->json('id');
        $boot = $this->getJson('/api/bootstrap');
        $this->assertSame(['Sam client'], array_column($boot->json('clients'), 'name'));
        $this->assertSame([], $boot->json('transactions'));
        $this->putJson("/api/clients/$theirClient", ['name' => 'C', 'type' => 'End User', 'region' => 'West Bank'])->assertForbidden();
        $this->putJson("/api/clients/$mine", ['name' => 'Sam client', 'type' => 'End User', 'region' => 'West Bank', 'notes' => 'ok'])->assertOk();
        $this->postJson("/api/transactions/$theirOffer/advance", ['status' => 'Agreement'])->assertForbidden();

        // An offer for his own client is his, and so is a later version of it, whoever wrote that.
        $p = Product::first();
        $offer = $this->postJson('/api/transactions', ['clientId' => (int) $mine, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming',
            'date' => '2026-11-02', 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 50]]])->assertCreated()->json('id');
        $this->postJson('/api/transactions', ['clientId' => $theirClient, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming',
            'date' => '2026-11-02', 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 50]]])->assertForbidden();
        $this->actingAs($owner);
        $this->postJson("/api/transactions/$offer/revise", ['clientId' => (int) $mine, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming',
            'date' => '2026-11-03', 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 2, 'unitPrice' => 50]]])->assertCreated();
        $this->actingAs($sam);
        $this->assertCount(2, $this->getJson('/api/bootstrap')->json('transactions'));
    }
}
