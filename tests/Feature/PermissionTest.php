<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PermissionTest extends TestCase
{
    use RefreshDatabase;

    private function user(string $role, ?array $perms = null, string $email = 'u@example.com'): User
    {
        return User::create(['name' => 'U', 'email' => $email, 'password' => 'secret123', 'role' => $role, 'permissions' => $perms]);
    }

    private function offer(): array
    {
        $c = Client::firstOrCreate(['name' => 'C'], ['type' => 'End User', 'region' => 'West Bank']);
        $p = Product::firstOrCreate(['name' => 'Lock'], ['category' => 'Door Lock', 'stock_on_hand' => 5, 'cost' => 40]);

        return ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming', 'date' => '2026-11-01',
            'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 100]]];
    }

    public function test_the_sales_starting_point(): void
    {
        $this->actingAs($this->user('staff'));
        $this->postJson('/api/transactions', $this->offer())->assertCreated();
        $this->postJson('/api/products', ['name' => 'X', 'category' => 'Accessory'])->assertForbidden();
        $this->postJson('/api/expenses', ['date' => '2026-11-01', 'category' => 'Rent', 'amount' => 5])->assertForbidden();
        $boot = $this->getJson('/api/bootstrap')->assertOk();
        $this->assertSame(2, $boot->json('user.access.sales'));
        $this->assertSame([], $boot->json('expenses'));
        $this->assertSame([], $boot->json('suppliers'));
        $this->assertEquals(0, $boot->json('products.0.cost'));
        $this->assertNull($boot->json('permissionAreas'));
    }

    public function test_an_account_can_be_narrowed_or_widened_area_by_area(): void
    {
        // Sales who may only look at deals, but may see and change money, and see costs.
        $this->actingAs($this->user('staff', ['sales' => 1, 'money' => 2, 'costs' => 1]));
        $this->postJson('/api/transactions', $this->offer())->assertForbidden();
        $this->postJson('/api/expenses', ['date' => '2026-11-01', 'category' => 'Rent', 'description' => 'Office', 'amount' => 5, 'paymentMethod' => 'Cash'])
            ->assertCreated();
        $boot = $this->getJson('/api/bootstrap');
        $this->assertCount(1, $boot->json('expenses'));
        $this->assertEquals(40, $boot->json('products.0.cost'));
        // Accounts and backups stay with the owner whatever is set.
        $this->getJson('/api/backups')->assertForbidden();
        $this->postJson('/api/users', ['name' => 'X', 'email' => 'x@example.com', 'password' => 'secret123', 'role' => 'staff'])->assertForbidden();
    }

    public function test_an_admin_given_purchasing_can_order(): void
    {
        $this->actingAs($this->user('admin'));
        $this->postJson('/api/suppliers', ['name' => 'S'])->assertForbidden();
        $this->actingAs($this->user('admin', ['purchasing' => 2], 'a2@example.com'));
        $this->postJson('/api/suppliers', ['name' => 'S'])->assertCreated();
        $this->assertCount(1, $this->getJson('/api/bootstrap')->json('suppliers'));
    }

    public function test_hidden_areas_are_not_sent(): void
    {
        $this->actingAs($this->user('owner', null, 'o@example.com'));
        $this->postJson('/api/transactions', $this->offer())->assertCreated();
        $this->actingAs($this->user('staff', ['sales' => 0, 'projects' => 0, 'contacts' => 0, 'inventory' => 1]));
        $boot = $this->getJson('/api/bootstrap');
        $this->assertSame([], $boot->json('transactions'));
        $this->assertSame([], $boot->json('clients'));
        $this->assertCount(1, $boot->json('products'));
    }

    public function test_the_owner_sets_access_when_adding_an_account(): void
    {
        $this->actingAs($this->user('owner', null, 'o@example.com'));
        $this->assertNotNull($this->getJson('/api/bootstrap')->json('permissionAreas.areas'));
        $id = $this->postJson('/api/users', ['name' => 'N', 'email' => 'n@example.com', 'password' => 'secret123', 'role' => 'staff',
            'permissions' => ['reports' => 2, 'settings' => 1, 'team' => 1, 'nonsense' => 2]])->assertCreated()->json('id');
        // Levels an area does not offer fall to the one below; unknown areas are dropped.
        $this->assertSame(['reports' => 1, 'team' => 1, 'settings' => 0], User::find($id)->permissions);
        $this->assertSame(2, User::find($id)->access()['sales']);   // the rest from the Sales starting point

        $this->putJson("/api/users/$id", ['name' => 'N', 'email' => 'n@example.com', 'role' => 'staff', 'permissions' => null])->assertOk();
        $this->assertNull(User::find($id)->permissions);
    }

    public function test_an_account_kept_to_the_48_region(): void
    {
        $this->actingAs($this->user('owner', null, 'o@example.com'));
        $wb = $this->postJson('/api/transactions', $this->offer())->json('id');
        $in48 = $this->postJson('/api/transactions', ['region' => '48 Region'] + $this->offer())->json('id');
        $this->postJson('/api/clients', ['name' => 'Haifa Co', 'type' => 'End User', 'region' => '48 Region'])->assertCreated();
        $wbProject = $this->postJson('/api/projects', ['name' => 'WB', 'type' => 'Villa', 'region' => 'West Bank'])->json('id');
        $p48 = $this->postJson('/api/projects', ['name' => 'Nazareth', 'type' => 'Shop', 'region' => '48 Region'])->json('id');

        $this->actingAs($this->user('staff', ['regions' => ['sales' => '48 Region', 'projects' => '48 Region', 'contacts' => '48 Region', 'nonsense' => 'X']]));
        $boot = $this->getJson('/api/bootstrap');
        $this->assertSame([$in48], array_column($boot->json('transactions'), 'id'));
        $this->assertSame([$p48], array_column($boot->json('projects'), 'id'));
        $this->assertSame(['Haifa Co'], array_column($boot->json('clients'), 'name'));
        $this->assertEquals(['sales' => '48 Region', 'projects' => '48 Region', 'contacts' => '48 Region'], $boot->json('user.regions'));

        // Offers: only 48 ones, new or existing.
        $this->postJson('/api/transactions', $this->offer())->assertForbidden();
        $this->postJson('/api/transactions', ['region' => '48 Region'] + $this->offer())->assertCreated();
        $this->postJson("/api/transactions/$wb/advance", ['status' => 'Agreement'])->assertForbidden();
        $this->postJson("/api/transactions/$in48/advance", ['status' => 'Agreement'])->assertOk();
        // Projects and contacts the same way.
        $this->putJson("/api/projects/$wbProject", ['name' => 'Mine now'])->assertForbidden();
        $this->putJson("/api/projects/$p48", ['region' => 'West Bank'])->assertForbidden();
        $this->postJson("/api/transactions/$in48/project", ['projectId' => (int) $wbProject])->assertForbidden();
        $this->postJson("/api/transactions/$in48/project", ['projectId' => (int) $p48])->assertOk();
        $this->postJson('/api/clients', ['name' => 'Ramallah Co', 'type' => 'End User', 'region' => 'West Bank'])->assertForbidden();
        $wbClient = Client::where('name', 'C')->value('id');
        $this->putJson("/api/clients/$wbClient", ['name' => 'Renamed', 'type' => 'End User', 'region' => 'West Bank'])->assertForbidden();
        $this->deleteJson("/api/clients/$wbClient")->assertForbidden();
    }
}
