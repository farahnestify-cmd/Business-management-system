<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Product;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UndoRedoTest extends TestCase
{
    use RefreshDatabase;

    private function owner(string $email = 'o@example.com'): User
    {
        return User::create(['name' => 'O', 'email' => $email, 'password' => 'secret123', 'role' => 'owner']);
    }

    public function test_a_new_record_and_an_edit_go_back_and_forth(): void
    {
        $this->actingAs($this->owner());
        $id = $this->postJson('/api/products', ['name' => 'Lock', 'category' => 'Door Lock', 'stockOnHand' => 4])->json('id');
        $this->putJson("/api/products/$id", ['name' => 'Smart lock', 'category' => 'Door Lock'])->assertOk();
        $this->assertSame('Edit product', $this->getJson('/api/bootstrap')->json('history.undo'));

        $this->postJson('/api/history/undo')->assertOk()->assertJsonPath('message', 'Undone: Edit product');
        $this->assertSame('Lock', Product::find($id)->name);
        $this->postJson('/api/history/undo')->assertOk();
        $this->assertNull(Product::find($id));
        $this->postJson('/api/history/undo')->assertStatus(409);

        $this->postJson('/api/history/redo')->assertOk()->assertJsonPath('history.redo', 'Edit product');
        $this->assertSame('Lock', Product::find($id)->name);
        $this->postJson('/api/history/redo')->assertOk();
        $this->assertSame('Smart lock', Product::find($id)->name);
        $this->postJson('/api/history/redo')->assertStatus(409);
    }

    public function test_a_new_action_ends_what_could_be_redone(): void
    {
        $this->actingAs($this->owner());
        $this->postJson('/api/products', ['name' => 'A', 'category' => 'Accessory'])->assertCreated();
        $this->postJson('/api/history/undo')->assertOk();
        $this->postJson('/api/products', ['name' => 'B', 'category' => 'Accessory'])->assertCreated();
        $this->assertNull($this->getJson('/api/bootstrap')->json('history.redo'));
    }

    public function test_a_deleted_deal_comes_back_with_its_lines_and_payments(): void
    {
        $this->actingAs($this->owner());
        $c = Client::create(['name' => 'C', 'type' => 'End User', 'region' => 'West Bank']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $id = $this->postJson('/api/transactions', [
            'clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming', 'date' => '2026-11-01',
            'paid' => 50, 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 2, 'unitPrice' => 100]],
        ])->json('id');

        // Deleting the contact is refused while it has deals; deleting the deal's payment is not.
        $payment = Transaction::find($id)->payments()->first();
        $this->deleteJson('/api/payments/'.$payment->id)->assertOk();
        $this->assertSame(0, Transaction::find($id)->payments()->count());
        $this->postJson('/api/history/undo')->assertOk();
        $this->assertSame(1, Transaction::find($id)->payments()->count());

        // Delivery: stock leaves the shelf; undo puts it back and the lines with it.
        foreach (['Agreement', 'Invoiced'] as $s) {
            $this->postJson("/api/transactions/$id/advance", ['status' => $s])->assertOk();
        }
        $this->postJson("/api/transactions/$id/deliver")->assertOk();
        $this->assertSame(3, $p->fresh()->stock_on_hand);
        $this->postJson('/api/history/undo')->assertOk();
        $this->assertSame(5, $p->fresh()->stock_on_hand);
        $this->assertSame('Invoiced', Transaction::find($id)->status);
        $this->assertSame(0, (int) Transaction::find($id)->items()->first()->delivered_qty);
        $this->postJson('/api/history/redo')->assertOk();
        $this->assertSame(3, $p->fresh()->stock_on_hand);
        $this->assertSame('Delivered', Transaction::find($id)->status);
    }

    public function test_a_quotation_edit_brings_its_lines_back(): void
    {
        $this->actingAs($this->owner());
        $c = Client::create(['name' => 'C', 'type' => 'End User', 'region' => 'West Bank']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $q = Product::create(['name' => 'Hub', 'category' => 'Accessory', 'stock_on_hand' => 5]);
        $offer = fn ($pid, $qty) => [
            'clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming', 'date' => '2026-11-01',
            'lines' => [['kind' => 'product', 'productId' => $pid, 'qty' => $qty, 'unitPrice' => 100]],
        ];
        $id = $this->postJson('/api/transactions', $offer($p->id, 2))->json('id');
        $this->putJson("/api/transactions/$id", $offer($q->id, 7))->assertOk();
        $this->assertSame('Hub', Transaction::find($id)->items()->first()->name);

        $this->postJson('/api/history/undo')->assertOk();
        $items = Transaction::find($id)->items()->get();
        $this->assertCount(1, $items);
        $this->assertSame('Lock', $items[0]->name);
        $this->assertSame(2, $items[0]->qty);
    }

    public function test_someone_elses_later_change_is_never_overwritten(): void
    {
        $me = $this->owner();
        $other = $this->owner('x@example.com');
        $this->actingAs($me);
        $id = $this->postJson('/api/products', ['name' => 'Lock', 'category' => 'Door Lock'])->json('id');
        $this->putJson("/api/products/$id", ['name' => 'Mine', 'category' => 'Door Lock'])->assertOk();

        $this->actingAs($other);
        $this->putJson("/api/products/$id", ['name' => 'Theirs', 'category' => 'Door Lock'])->assertOk();
        // Each person undoes only their own steps.
        $this->assertSame('Edit product', $this->getJson('/api/bootstrap')->json('history.undo'));

        $this->actingAs($me);
        $this->postJson('/api/history/undo')->assertStatus(409);
        $this->assertSame('Theirs', Product::find($id)->name);
    }

    public function test_a_deleted_contact_returns_with_the_bin_emptied_of_it(): void
    {
        $this->actingAs($this->owner());
        $id = $this->postJson('/api/clients', ['name' => 'Kept', 'type' => 'End User', 'region' => 'West Bank'])->json('id');
        $this->deleteJson("/api/clients/$id")->assertOk();
        $this->assertNull(Client::find($id));
        $this->assertCount(1, $this->getJson('/api/bootstrap')->json('trash'));

        $this->postJson('/api/history/undo')->assertOk()->assertJsonPath('message', 'Undone: Delete contact');
        $this->assertSame('Kept', Client::find($id)->name);
        $this->assertCount(0, $this->getJson('/api/bootstrap')->json('trash'));
    }

    public function test_the_stock_order_can_be_arranged_and_undone(): void
    {
        $this->actingAs($this->owner());
        $ids = [];
        foreach (['A', 'B', 'C'] as $n) {
            $ids[$n] = (int) $this->postJson('/api/products', ['name' => $n, 'category' => 'Accessory', 'imageData' => 'data:image/png;base64,'.str_repeat('A', 4000)])->json('id');
        }
        $names = fn () => array_column($this->getJson('/api/bootstrap')->json('products'), 'name');
        $this->assertSame(['A', 'B', 'C'], $names());

        $this->postJson('/api/stock_order', ['kind' => 'product', 'ids' => [$ids['C'], $ids['A'], $ids['B']]])->assertOk();
        $this->assertSame(['C', 'A', 'B'], $names());
        // A new item goes to the end.
        $this->postJson('/api/products', ['name' => 'D', 'category' => 'Accessory'])->assertCreated();
        $this->assertSame(['C', 'A', 'B', 'D'], $names());
        $this->postJson('/api/history/undo')->assertOk();   // the new item
        $this->postJson('/api/history/undo')->assertOk()->assertJsonPath('message', 'Undone: Stock order');
        $this->assertSame(['A', 'B', 'C'], $names());

        // The step keeps only what moved, not the pictures.
        $files = \Illuminate\Support\Facades\Storage::disk('local')->files('history');
        $step = collect($files)->map(fn ($f) => \Illuminate\Support\Facades\Storage::disk('local')->get($f))->first(fn ($j) => str_contains($j, '"position"') && ! str_contains($j, '"name"'));
        $this->assertNotNull($step);
        $this->assertStringNotContainsString('base64', $step);

        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $this->postJson('/api/stock_order', ['kind' => 'product', 'ids' => [$ids['B']]])->assertForbidden();
    }
}
