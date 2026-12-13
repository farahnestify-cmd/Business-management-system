<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ChequeTest extends TestCase
{
    use RefreshDatabase;

    private function deal(array $extra = []): string
    {
        $c = Client::firstOrCreate(['name' => 'C'], ['type' => 'End User', 'region' => 'West Bank']);
        $p = Product::firstOrCreate(['name' => 'Lock'], ['category' => 'Door Lock', 'stock_on_hand' => 5]);

        return $this->postJson('/api/transactions', $extra + [
            'clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming', 'date' => '2026-12-13',
            'milestones' => [['label' => 'Deposit', 'amount' => 100], ['label' => 'Rest', 'amount' => 100]],
            'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 2, 'unitPrice' => 100]],
        ])->assertCreated()->json('id');
    }

    public function test_a_cheque_is_kept_with_its_details_and_moves_to_cleared(): void
    {
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        // Taken by sales with the offer: number, bank, the date it can be cashed.
        $id = $this->deal(['paid' => 100, 'method' => 'Cheque', 'chequeNo' => '004512', 'chequeBank' => 'Bank of Palestine', 'chequeDue' => '2027-01-15']);
        $p = Payment::where('transaction_id', $id)->first();
        $this->assertSame(['004512', 'Bank of Palestine', '2027-01-15', 'received'], [$p->cheque_no, $p->cheque_bank, substr((string) $p->cheque_due, 0, 10), $p->cheque_status]);
        $this->assertSame('received', $this->getJson('/api/bootstrap')->json('transactions.0.payments.0.chequeStatus'));

        // Sales can correct the details, but not say it cleared or bounced.
        $this->putJson("/api/payments/{$p->id}/cheque", ['chequeNo' => '004513'])->assertOk();
        $this->putJson("/api/payments/{$p->id}/cheque", ['status' => 'cleared'])->assertForbidden();

        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $this->putJson("/api/payments/{$p->id}/cheque", ['status' => 'deposited'])->assertOk();
        $this->putJson("/api/payments/{$p->id}/cheque", ['status' => 'cleared'])->assertOk()->assertJsonPath('payment.chequeStatus', 'cleared');
        $this->assertEquals(100, Transaction::find($id)->paid());

        // A cash payment is no cheque.
        $cash = Transaction::find($id)->payments()->create(['date' => '2026-12-13', 'amount' => 5, 'method' => 'Cash', 'type' => 'x']);
        $this->putJson("/api/payments/{$cash->id}/cheque", ['status' => 'bounced'])->assertStatus(409);
    }

    public function test_a_bounced_cheque_is_owed_again_and_its_stage_is_due_again(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $id = $this->deal();
        $tx = Transaction::find($id);
        $stage = $tx->milestones()->first();
        $this->postJson("/api/transactions/$id/milestones/{$stage->id}/pay", ['method' => 'Cheque', 'chequeNo' => '77', 'chequeDue' => '2026-12-20'])->assertOk();
        $p = Payment::where('transaction_id', $id)->first();
        $this->assertEquals(100, $tx->fresh()->paid());

        $this->putJson("/api/payments/{$p->id}/cheque", ['status' => 'bounced'])->assertOk();
        $this->assertEquals(0, $tx->fresh()->paid());
        $this->assertNull($stage->fresh()->payment_id);
        // The stage can be paid again, now in cash.
        $this->postJson("/api/transactions/$id/milestones/{$stage->id}/pay", ['method' => 'Cash'])->assertOk();
        $this->assertEquals(100, $tx->fresh()->paid());

        // Undo puts the cheque back as it was before it bounced... after the cash payment is undone first.
        $this->postJson('/api/history/undo')->assertOk();
        $this->postJson('/api/history/undo')->assertOk()->assertJsonPath('message', 'Undone: Cheque');
        $this->assertSame('received', $p->fresh()->cheque_status);
        $this->assertSame($p->id, $stage->fresh()->payment_id);
    }
}
