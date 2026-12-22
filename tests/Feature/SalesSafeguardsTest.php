<?php

namespace Tests\Feature;

use App\Models\Base;
use App\Models\Client;
use App\Models\Cover;
use App\Models\Payment;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SalesSafeguardsTest extends TestCase
{
    use RefreshDatabase;

    private Client $client;

    private Product $product;

    protected function setUp(): void
    {
        parent::setUp();
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $this->client = Client::create(['name' => 'C', 'type' => 'End User', 'region' => 'West Bank']);
        $this->product = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'cost' => 50, 'stock_on_hand' => 3]);
    }

    private function quote(int $qty = 2, float $price = 100, float $paid = 0): string
    {
        return $this->postJson('/api/transactions', [
            'clientId' => $this->client->id, 'region' => 'West Bank', 'dealType' => 'Direct',
            'serviceType' => 'Without Programming', 'date' => now()->toDateString(), 'paid' => $paid,
            'lines' => [['kind' => 'product', 'productId' => $this->product->id, 'qty' => $qty, 'unitPrice' => $price]],
        ])->assertCreated()->json('id');
    }

    private function moveTo(string $id, string ...$stages): void
    {
        foreach ($stages as $s) {
            $this->postJson("/api/transactions/$id/advance", ['status' => $s, 'reason' => $s === 'Cancelled' ? 'Client changed plans' : null])->assertOk();
        }
    }

    public function test_payments_cannot_exceed_what_is_owed(): void
    {
        $id = $this->quote(2, 100, 50);
        $this->postJson("/api/transactions/$id/payments", ['amount' => 151, 'method' => 'Cash'])->assertStatus(422);
        $this->postJson("/api/transactions/$id/payments", ['amount' => 150, 'method' => 'Cash'])->assertOk();
        $this->postJson("/api/transactions/$id/payments", ['amount' => 1, 'method' => 'Cash'])
            ->assertStatus(422)->assertJsonPath('message', 'This deal is already paid in full.');
    }

    public function test_down_payment_cannot_exceed_the_offer_total(): void
    {
        $this->postJson('/api/transactions', [
            'clientId' => $this->client->id, 'region' => 'West Bank', 'dealType' => 'Direct',
            'serviceType' => 'Without Programming', 'date' => now()->toDateString(), 'paid' => 500,
            'lines' => [['kind' => 'product', 'productId' => $this->product->id, 'qty' => 1, 'unitPrice' => 100]],
        ])->assertStatus(422);
    }

    public function test_delivery_hands_over_what_is_in_stock_and_keeps_the_rest_waiting(): void
    {
        $id = $this->quote(5);
        $this->moveTo($id, 'Agreement', 'Invoiced');

        $res = $this->postJson("/api/transactions/$id/deliver")->assertOk();
        $this->assertFalse($res->json('complete'));
        $this->assertSame([['name' => 'Lock', 'qty' => 3]], $res->json('delivered'));
        $this->assertSame([['name' => 'Lock', 'qty' => 2]], $res->json('waiting'));
        $this->assertSame(0, $this->product->fresh()->stock_on_hand);

        $tx = collect($this->getJson('/api/bootstrap')->json('transactions'))->firstWhere('id', $id);
        $this->assertSame('Invoiced', $tx['status']);
        $this->assertSame(3, $tx['lineItems'][0]['deliveredQty']);

        // Nothing on the shelf: refused, nothing changes.
        $this->postJson("/api/transactions/$id/deliver")->assertStatus(422);
        // Part delivered goods cannot be cancelled away.
        $this->postJson("/api/transactions/$id/advance", ['status' => 'Cancelled', 'reason' => 'Client changed plans'])->assertStatus(409);

        $this->product->update(['stock_on_hand' => 4]);
        $this->assertTrue($this->postJson("/api/transactions/$id/deliver")->assertOk()->json('complete'));
        $this->assertSame(2, $this->product->fresh()->stock_on_hand);
        $this->assertDatabaseHas('transactions', ['id' => $id, 'status' => 'Delivered']);
        $this->postJson("/api/transactions/$id/deliver")->assertStatus(409);
    }

    public function test_each_delivery_round_is_logged_for_the_item_history(): void
    {
        $id = $this->quote(5);
        $this->moveTo($id, 'Agreement', 'Invoiced');
        $this->postJson("/api/transactions/$id/deliver")->assertOk();
        $this->product->update(['stock_on_hand' => 2]);
        $this->postJson("/api/transactions/$id/deliver")->assertOk();

        $log = $this->getJson('/api/bootstrap')->json('deliveries');
        $this->assertCount(2, $log);
        $this->assertEqualsCanonicalizing([3, 2], array_column($log, 'qty'));
        $this->assertSame((string) $this->product->id, $log[0]['productId']);
        $this->assertSame($id, $log[0]['transactionId']);
        $this->assertSame('O', $log[0]['by']);
    }

    public function test_bases_go_out_as_far_as_the_shelf_allows_and_covers_wait_for_printing(): void
    {
        $base = Base::create(['name' => 'Switch', 'line' => 'Q', 'stock_on_hand' => 4]);
        $cover = Cover::create(['name' => 'Black', 'line' => 'Q', 'stock_on_hand' => 1]);
        $id = $this->postJson('/api/transactions', [
            'clientId' => $this->client->id, 'region' => 'West Bank', 'dealType' => 'Direct',
            'serviceType' => 'Without Programming', 'date' => now()->toDateString(),
            'lines' => [['kind' => 'combo', 'baseId' => $base->id, 'coverId' => $cover->id, 'qty' => 6, 'unitPrice' => 40]],
        ])->assertCreated()->json('id');
        $this->moveTo($id, 'Agreement', 'Invoiced');

        $this->postJson("/api/transactions/$id/advance", ['status' => 'Delivered'])->assertOk()
            ->assertJsonPath('waiting.0.qty', 2);
        $this->assertSame(0, $base->fresh()->stock_on_hand);
        $this->assertSame(1, $cover->fresh()->stock_on_hand);
    }

    public function test_cancelled_deal_with_payment_can_be_refunded_in_full_only(): void
    {
        $id = $this->quote(2, 100, 80);
        $this->moveTo($id, 'Cancelled');

        $this->postJson("/api/transactions/$id/payments", ['amount' => 10, 'method' => 'Cash'])->assertStatus(409);
        $this->postJson("/api/transactions/$id/refunds", ['amount' => 81, 'method' => 'Cash'])->assertStatus(422);
        $this->postJson("/api/transactions/$id/refunds", ['amount' => 80, 'method' => 'Cash'])->assertOk();
        $this->postJson("/api/transactions/$id/refunds", ['amount' => 1, 'method' => 'Cash'])->assertStatus(422);

        $this->assertDatabaseHas('payments', ['transaction_id' => $id, 'type' => 'Refund', 'amount' => -80]);
    }

    public function test_live_deal_refund_is_limited_to_overpayment(): void
    {
        $id = $this->quote(1, 100, 100);
        $this->postJson("/api/transactions/$id/refunds", ['amount' => 10, 'method' => 'Cash'])->assertStatus(422);
    }

    public function test_quotation_can_be_edited_until_it_becomes_an_agreement(): void
    {
        $id = $this->quote(2, 100);
        $partner = Client::create(['name' => 'P', 'type' => 'Partner', 'region' => '48 Region']);

        $res = $this->putJson("/api/transactions/$id", [
            'clientId' => $partner->id, 'region' => '48 Region', 'dealType' => 'Partner',
            'serviceType' => 'With Programming', 'date' => now()->toDateString(), 'notes' => 'changed',
            'lines' => [['kind' => 'product', 'productId' => $this->product->id, 'qty' => 1, 'unitPrice' => 75]],
        ])->assertOk();
        $this->assertSame(now()->format('ym').'LP01', $res->json('refNo'));

        $tx = collect($this->getJson('/api/bootstrap')->json('transactions'))->firstWhere('id', $id);
        $this->assertSame('P', $tx['clientName']);
        $this->assertCount(1, $tx['lineItems']);
        $this->assertEquals(75, $tx['lineItems'][0]['unitPrice']);

        $this->moveTo($id, 'Agreement');
        $this->putJson("/api/transactions/$id", [
            'clientId' => $partner->id, 'region' => '48 Region', 'dealType' => 'Partner', 'serviceType' => 'With Programming',
            'date' => now()->toDateString(), 'lines' => [['kind' => 'product', 'productId' => $this->product->id, 'qty' => 1, 'unitPrice' => 1]],
        ])->assertStatus(409);
    }

    public function test_edit_cannot_drop_total_below_what_was_paid(): void
    {
        $id = $this->quote(2, 100, 150);
        $this->putJson("/api/transactions/$id", [
            'clientId' => $this->client->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming',
            'date' => now()->toDateString(), 'lines' => [['kind' => 'product', 'productId' => $this->product->id, 'qty' => 1, 'unitPrice' => 100]],
        ])->assertStatus(422);
    }

    public function test_only_the_owner_can_delete_a_payment(): void
    {
        $id = $this->quote(2, 100, 50);
        $payment = Payment::where('transaction_id', $id)->first();

        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $this->deleteJson("/api/payments/{$payment->id}")->assertForbidden();

        $this->actingAs(User::where('role', 'owner')->first());
        $this->deleteJson("/api/payments/{$payment->id}")->assertOk();
        $this->assertDatabaseMissing('payments', ['id' => $payment->id]);
    }

    public function test_a_cancellation_records_who_when_and_why(): void
    {
        $this->actingAs($owner = User::create(['name' => 'Farah', 'email' => 'f@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $c = Client::create(['name' => 'C', 'type' => 'End User', 'region' => 'West Bank']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $id = $this->postJson('/api/transactions', [
            'clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming', 'date' => '2026-11-01',
            'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 100]],
        ])->json('id');

        $this->postJson("/api/transactions/$id/advance", ['status' => 'Cancelled'])->assertStatus(422);
        $undo = $this->postJson("/api/transactions/$id/advance", ['status' => 'Cancelled', 'reason' => 'Went with another installer'])->assertOk()->json('undo');

        $tx = collect($this->getJson('/api/bootstrap')->json('transactions'))->firstWhere('id', $id);
        $this->assertSame('Farah', $tx['cancelledByName']);
        $this->assertSame('Went with another installer', $tx['cancelReason']);
        $this->assertNotNull($tx['cancelledAt']);

        // Undoing the cancellation clears it.
        $this->postJson("/api/undo/$undo")->assertOk();
        $tx = collect($this->getJson('/api/bootstrap')->json('transactions'))->firstWhere('id', $id);
        $this->assertSame('Quotation', $tx['status']);
        $this->assertSame('', $tx['cancelReason']);
    }
}
