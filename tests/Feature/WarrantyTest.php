<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Product;
use App\Models\ServiceRequest;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WarrantyTest extends TestCase
{
    use RefreshDatabase;

    private function offer(array $extra = []): string
    {
        $c = Client::firstOrCreate(['name' => 'Home'], ['type' => 'End User', 'region' => 'West Bank', 'phone' => '0599 111 222']);
        $p = Product::firstOrCreate(['name' => 'Lock'], ['category' => 'Door Lock', 'stock_on_hand' => 5]);

        return $this->postJson('/api/transactions', $extra + ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct',
            'serviceType' => 'Without Programming', 'date' => '2026-12-13', 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 100]]])
            ->assertCreated()->json('id');
    }

    public function test_the_warranty_belongs_to_the_offer(): void
    {
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $this->assertSame(36, $this->getJson('/api/bootstrap')->json('settings.warrantyMonths'));

        // Written with its own length; the start is left to the day it is agreed.
        $id = $this->offer(['warrantyMonths' => 24]);
        $this->assertSame(24, Transaction::find($id)->warranty_months);
        $this->assertNull($this->getJson('/api/bootstrap')->json('transactions.0.warrantyStart'));

        // Changed afterwards: length and start, on every version of the offer.
        $this->putJson("/api/transactions/$id/warranty", ['months' => 12, 'start' => '2027-01-01'])->assertOk();
        $this->assertSame([12, '2027-01-01'], [Transaction::find($id)->warranty_months, substr((string) Transaction::find($id)->warranty_start, 0, 10)]);
        // Back to the defaults.
        $this->putJson("/api/transactions/$id/warranty", ['months' => null, 'start' => null])->assertOk();
        $this->assertNull(Transaction::find($id)->warranty_months);

        // An account that cannot change offers cannot change their warranty.
        $this->actingAs(User::create(['name' => 'V', 'email' => 'v@example.com', 'password' => 'secret123', 'role' => 'staff', 'permissions' => ['sales' => 1]]));
        $this->putJson("/api/transactions/$id/warranty", ['months' => 6])->assertForbidden();
    }

    public function test_service_requests_on_an_offer(): void
    {
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $tid = $this->offer(['salesOrder' => true]);
        $c = Client::first();

        $id = $this->postJson('/api/service_requests', ['clientId' => $c->id, 'transactionId' => (int) $tid, 'itemName' => 'Lock',
            'issue' => 'Does not unlock from the app', 'status' => 'open', 'inWarranty' => true])->assertCreated()->json('id');
        $sr = ServiceRequest::find($id);
        $this->assertSame([(int) $tid, 'Lock', 'open', true], [$sr->transaction_id, $sr->item_name, $sr->status, $sr->in_warranty]);
        $this->assertSame(now()->toDateString(), substr((string) $sr->opened_on, 0, 10));

        // Done dates it; opened again clears the date.
        $body = ['clientId' => $c->id, 'transactionId' => (int) $tid, 'itemName' => 'Lock', 'issue' => 'Does not unlock from the app', 'inWarranty' => true, 'technician' => 'Ahmad'];
        $this->putJson("/api/service_requests/$id", $body + ['status' => 'done', 'resolution' => 'Re-paired with the hub'])->assertOk();
        $this->assertNotNull(ServiceRequest::find($id)->closed_on);
        $this->putJson("/api/service_requests/$id", $body + ['status' => 'in_progress'])->assertOk();
        $this->assertNull(ServiceRequest::find($id)->closed_on);
        $this->assertSame('Ahmad', $this->getJson('/api/bootstrap')->json('serviceRequests.0.technician'));

        $this->deleteJson("/api/service_requests/$id")->assertOk();
        $this->assertNull(ServiceRequest::find($id));

        // An account without the service area sees none of it.
        $this->actingAs(User::create(['name' => 'X', 'email' => 'x@example.com', 'password' => 'secret123', 'role' => 'staff', 'permissions' => ['service' => 0]]));
        $this->postJson('/api/service_requests', ['clientId' => $c->id, 'issue' => 'x', 'status' => 'open'])->assertForbidden();
        $this->assertSame([], $this->getJson('/api/bootstrap')->json('serviceRequests'));
    }

    public function test_the_owner_sets_the_usual_warranty(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $this->assertStringContainsString('manufacturing defects', $this->getJson('/api/bootstrap')->json('settings.termsWarranty'));
        $this->putJson('/api/settings', ['name' => 'nestify', 'warrantyMonths' => 24, 'termsWarranty' => 'Our own words.'])->assertOk()
            ->assertJsonPath('warrantyMonths', 24)->assertJsonPath('termsWarranty', 'Our own words.');
        // Saving the other settings leaves the wording as it is.
        $this->putJson('/api/settings', ['name' => 'nestify'])->assertOk()->assertJsonPath('termsWarranty', 'Our own words.');
    }
}
