<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Delivery;
use App\Models\Product;
use App\Models\ServiceRequest;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WarrantyTest extends TestCase
{
    use RefreshDatabase;

    public function test_warranty_months_and_service_requests(): void
    {
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $boot = $this->getJson('/api/bootstrap');
        $this->assertSame(36, $boot->json('settings.warrantyMonths'));
        $this->assertSame(2, $boot->json('user.access.service'));

        // A sales order delivers at once; the delivery is what the warranty runs from.
        $c = Client::create(['name' => 'Home', 'type' => 'End User', 'region' => 'West Bank', 'phone' => '0599 111 222']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5, 'warranty_months' => 12]);
        $this->postJson('/api/transactions', ['salesOrder' => true, 'clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct',
            'serviceType' => 'Without Programming', 'date' => '2026-12-13', 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 100]]])
            ->assertCreated();
        $delivery = Delivery::first();
        $boot = $this->getJson('/api/bootstrap');
        $this->assertSame((string) $delivery->transaction_item_id, $boot->json('deliveries.0.lineId'));
        $this->assertSame(12, $boot->json('products.0.warrantyMonths'));

        // The client calls: a request on the delivered item takes the item's name and deal.
        $id = $this->postJson('/api/service_requests', ['clientId' => $c->id, 'deliveryId' => $delivery->id, 'issue' => 'Does not unlock from the app',
            'status' => 'open', 'inWarranty' => true])->assertCreated()->json('id');
        $sr = ServiceRequest::find($id);
        $this->assertSame(['Lock', $delivery->transaction_id, 'open', true], [$sr->item_name, $sr->transaction_id, $sr->status, $sr->in_warranty]);
        $this->assertSame(now()->toDateString(), substr((string) $sr->opened_on, 0, 10));   // opened today unless said otherwise

        // Done dates it; opened again clears the date.
        $body = ['clientId' => $c->id, 'deliveryId' => $delivery->id, 'issue' => 'Does not unlock from the app', 'inWarranty' => true, 'technician' => 'Ahmad'];
        $this->putJson("/api/service_requests/$id", $body + ['status' => 'done', 'resolution' => 'Re-paired with the hub'])->assertOk();
        $this->assertNotNull(ServiceRequest::find($id)->closed_on);
        $this->putJson("/api/service_requests/$id", $body + ['status' => 'in_progress'])->assertOk();
        $this->assertNull(ServiceRequest::find($id)->closed_on);
        $this->assertSame('Ahmad', $this->getJson('/api/bootstrap')->json('serviceRequests.0.technician'));

        // Deleted to the bin and back.
        $this->deleteJson("/api/service_requests/$id")->assertOk();
        $this->assertNull(ServiceRequest::find($id));

        // An account without the service area sees none of it.
        $this->actingAs(User::create(['name' => 'X', 'email' => 'x@example.com', 'password' => 'secret123', 'role' => 'staff', 'permissions' => ['service' => 0]]));
        $this->postJson('/api/service_requests', ['clientId' => $c->id, 'issue' => 'x', 'status' => 'open'])->assertForbidden();
        $this->assertSame([], $this->getJson('/api/bootstrap')->json('serviceRequests'));
    }

    public function test_the_owner_sets_the_default_and_an_item_its_own(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $this->putJson('/api/settings', ['name' => 'nestify', 'warrantyMonths' => 24])->assertOk()->assertJsonPath('warrantyMonths', 24);
        $id = $this->postJson('/api/products', ['name' => 'Hub', 'category' => 'Accessory', 'warrantyMonths' => 0])->json('id');
        $this->assertSame(0, Product::find($id)->warranty_months);
        $this->putJson("/api/products/$id", ['name' => 'Hub', 'category' => 'Accessory', 'warrantyMonths' => null])->assertOk();
        $this->assertNull(Product::find($id)->warranty_months);
    }
}
