<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\ClientAdvance;
use App\Models\Product;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdvancePaymentTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_payment_before_the_deal_waits_on_the_client_and_goes_onto_the_deal(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $c = Client::create(['name' => 'Villa', 'type' => 'End User', 'region' => 'West Bank']);
        $other = Client::create(['name' => 'Other', 'type' => 'End User', 'region' => 'West Bank']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);

        $this->postJson('/api/advances', ['clientId' => $c->id, 'amount' => 300, 'method' => 'Cheque', 'purpose' => 'Agreement',
            'note' => 'Deposit before the visit', 'chequeNo' => '1234', 'chequeBank' => 'Bank of Palestine', 'chequeDue' => '2027-01-15'])->assertCreated();
        $advance = ClientAdvance::first();
        $this->assertNull($advance->transaction_id);

        // Written later: the offer takes the advance as a payment, with its cheque details.
        $id = $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'With Programming',
            'date' => '2026-12-22', 'applyAdvances' => [$advance->id], 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 2, 'unitPrice' => 500]]])->assertCreated()->json('id');
        $tx = Transaction::find($id);
        $this->assertEqualsWithDelta(300, $tx->paid(), 0.01);
        $pay = $tx->payments()->first();
        $this->assertSame(['Cheque', '1234', 'received'], [$pay->method, $pay->cheque_no, $pay->cheque_status]);
        $this->assertSame((int) $id, (int) $advance->fresh()->transaction_id);
        $this->postJson("/api/advances/{$advance->id}/apply", ['transactionId' => $id])->assertStatus(422);   // used already
        $this->deleteJson("/api/advances/{$advance->id}")->assertStatus(409);

        // Another advance, applied from the deal; one bigger than the balance is refused; another client's is refused.
        $this->postJson('/api/advances', ['clientId' => $c->id, 'amount' => 800, 'method' => 'Cash'])->assertCreated();
        $big = ClientAdvance::latest('id')->first();
        $this->postJson("/api/advances/{$big->id}/apply", ['transactionId' => $id])->assertStatus(422);
        $this->postJson('/api/advances', ['clientId' => $other->id, 'amount' => 50, 'method' => 'Cash'])->assertCreated();
        $theirs = ClientAdvance::latest('id')->first();
        $this->postJson("/api/advances/{$theirs->id}/apply", ['transactionId' => $id])->assertStatus(422);
        $this->deleteJson("/api/advances/{$big->id}")->assertOk();

        // A payment with a note straight onto a deal.
        $this->postJson("/api/transactions/$id/payments", ['amount' => 100, 'method' => 'Bank Transfer', 'note' => 'Second instalment'])->assertOk();
        $this->assertSame('Second instalment', $tx->payments()->latest('id')->first()->note);
    }

    public function test_a_kept_cheque_is_deposited_and_keeps_that_on_the_deal(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $c = Client::create(['name' => 'Villa', 'type' => 'End User', 'region' => 'West Bank']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $this->postJson('/api/advances', ['clientId' => $c->id, 'amount' => 100, 'method' => 'Cheque', 'chequeNo' => '55'])->assertCreated();
        $a = ClientAdvance::first();
        $this->assertSame('received', $a->cheque_status);
        $this->putJson("/api/advances/{$a->id}/cheque", ['status' => 'deposited'])->assertOk();
        $this->putJson("/api/advances/{$a->id}/cheque", ['status' => 'cleared'])->assertStatus(422);
        $id = $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'With Programming',
            'date' => '2026-12-23', 'applyAdvances' => [$a->id], 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 500]]])->assertCreated()->json('id');
        $this->assertSame('deposited', Transaction::find($id)->payments()->first()->cheque_status);
    }
}
