<?php

namespace Tests\Feature;

use App\Models\Base;
use App\Models\Client;
use App\Models\Cover;
use App\Models\CoverType;
use App\Models\Product;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SalesOrderTest extends TestCase
{
    use RefreshDatabase;

    private function order(array $lines, array $extra = [])
    {
        $c = Client::firstOrCreate(['name' => 'Walk-in'], ['type' => 'End User', 'region' => 'West Bank']);

        return $this->postJson('/api/transactions', $extra + [
            'salesOrder' => true, 'clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct',
            'serviceType' => 'Without Programming', 'date' => '2026-12-09', 'lines' => $lines,
        ]);
    }

    public function test_a_sales_order_is_sold_and_delivered_at_once(): void
    {
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $res = $this->order([
            ['kind' => 'product', 'productId' => $p->id, 'qty' => 2, 'unitPrice' => 100],
            ['kind' => 'product', 'productId' => $p->id, 'qty' => 0, 'unitPrice' => 100],   // an optional row has no place here
        ], ['paid' => 50])->assertCreated()->assertJsonPath('complete', true);

        $tx = Transaction::find($res->json('id'));
        $this->assertStringStartsWith('SO-2612WD', $tx->ref_no);
        $this->assertSame('order', $tx->kind);
        $this->assertSame('Delivered', $tx->status);
        $this->assertSame('2026-12-09', substr((string) $tx->invoice_date, 0, 10));
        $this->assertCount(1, $tx->items);
        $this->assertSame(3, $p->fresh()->stock_on_hand);
        $this->assertSame(1, $tx->payments()->count());
        $this->assertSame('order', $this->getJson('/api/bootstrap')->json('transactions.0.kind'));

        // One step back with undo: the order goes, the stock comes back.
        $this->postJson('/api/history/undo')->assertOk();
        $this->assertNull(Transaction::find($tx->id));
        $this->assertSame(5, $p->fresh()->stock_on_hand);
    }

    public function test_what_is_not_in_stock_waits_on_to_deliver(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $in = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 1]);
        $out = Product::create(['name' => 'Hub', 'category' => 'Accessory', 'stock_on_hand' => 0]);

        $this->order([['kind' => 'product', 'productId' => $in->id, 'qty' => 3, 'unitPrice' => 10]])
            ->assertCreated()->assertJsonPath('complete', false)->assertJsonPath('waiting.0.qty', 2);
        $id = $this->order([['kind' => 'product', 'productId' => $out->id, 'qty' => 1, 'unitPrice' => 10]])
            ->assertCreated()->assertJsonPath('complete', false)->json('id');
        $this->assertSame('Invoiced', Transaction::find($id)->status);
    }

    public function test_a_base_needs_its_cover_colour(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        CoverType::create(['code' => 'Q', 'name' => 'Glass']);
        $base = Base::create(['name' => '1 gang', 'line' => 'Q', 'stock_on_hand' => 4]);
        $cover = Cover::create(['name' => 'Black Q', 'line' => 'Q', 'finish' => 'Glossy', 'stock_on_hand' => 4]);

        $this->order([['kind' => 'combo', 'baseId' => $base->id, 'coverType' => 'Q', 'qty' => 1, 'unitPrice' => 50]])->assertStatus(422);
        $this->order([['kind' => 'combo', 'baseId' => $base->id, 'coverId' => $cover->id, 'qty' => 1, 'unitPrice' => 50]])
            ->assertCreated()->assertJsonPath('complete', true);
        $this->assertSame(3, $base->fresh()->stock_on_hand);
        $this->assertSame(4, $cover->fresh()->stock_on_hand);   // printed and handed over through the print list
    }

    public function test_an_ordinary_offer_is_unchanged(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $id = $this->order([['kind' => 'product', 'productId' => $p->id, 'qty' => 2, 'unitPrice' => 100]], ['salesOrder' => false])->assertCreated()->json('id');
        $tx = Transaction::find($id);
        $this->assertSame(['offer', 'Quotation', 5], [$tx->kind, $tx->status, $p->fresh()->stock_on_hand]);
    }
}
