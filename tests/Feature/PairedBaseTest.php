<?php

namespace Tests\Feature;

use App\Models\Base;
use App\Models\Client;
use App\Models\Cover;
use App\Models\CoverType;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PairedBaseTest extends TestCase
{
    use RefreshDatabase;

    public function test_two_bases_share_one_line_and_one_cover(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        CoverType::create(['code' => '147', 'name' => '147 plate']);
        $a = Base::create(['name' => '2 gang lighting +', 'line' => '147', 'stock_on_hand' => 5, 'cost' => 10]);
        $b = Base::create(['name' => '3 gang curtain +', 'line' => '147', 'stock_on_hand' => 5, 'cost' => 12]);
        $cover = Cover::create(['name' => 'White 147', 'line' => '147', 'finish' => 'Matte', 'stock_on_hand' => 5, 'cost' => 3]);
        $c = Client::create(['name' => 'C', 'type' => 'End User', 'region' => 'West Bank']);
        $line = ['kind' => 'combo', 'baseId' => $a->id, 'base2Id' => $b->id, 'coverType' => '147', 'qty' => 2, 'unitPrice' => 90];
        $deal = ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming', 'date' => '2026-12-10'];

        // As a price offer: one line named after both, costed with both and the cover once.
        $id = $this->postJson('/api/transactions', $deal + ['lines' => [$line]])->assertCreated()->json('id');
        $li = Transaction::find($id)->items()->first();
        $this->assertSame('2 gang lighting + 3 gang curtain', $li->name);
        $this->assertEquals(10 + 12 + 3, (float) $li->cost_snapshot);
        $this->assertSame($id, $this->getJson('/api/bootstrap')->json('transactions.0.id'));
        $this->assertSame((string) $b->id, $this->getJson('/api/bootstrap')->json('transactions.0.lineItems.0.base2Id'));

        // Agreed, colours chosen (one cover for the pair), delivered: both bases and one cover leave the shelf.
        foreach (['Agreement', 'Invoiced'] as $s) {
            $this->postJson("/api/transactions/$id/advance", ['status' => $s])->assertOk();
        }
        $this->postJson("/api/transactions/$id/colours", ['lines' => [['lineId' => $li->id, 'covers' => [['coverId' => $cover->id, 'qty' => 2]]]]])->assertOk();
        $this->postJson("/api/transactions/$id/deliver")->assertOk();
        $this->assertSame([3, 3, 5], [$a->fresh()->stock_on_hand, $b->fresh()->stock_on_hand, $cover->fresh()->stock_on_hand]);   // the cover is printed later

        // A return puts both bases back.
        $this->postJson("/api/transactions/$id/returns", ['lineId' => $li->id, 'qty' => 1, 'outcome' => 'replace'])->assertOk();
        $this->assertSame([4, 4, 5], [$a->fresh()->stock_on_hand, $b->fresh()->stock_on_hand, $cover->fresh()->stock_on_hand]);

        // A base on a deal as the second half cannot be deleted either.
        $this->deleteJson("/api/bases/{$b->id}")->assertStatus(409);

        // As a sales order: delivered at once, the scarcer base decides how many go out.
        $b->update(['stock_on_hand' => 1]);
        $this->postJson('/api/transactions', $deal + ['salesOrder' => true, 'lines' => [['coverId' => $cover->id] + $line]])
            ->assertCreated()->assertJsonPath('complete', false)->assertJsonPath('waiting.0.qty', 1);
        $this->assertSame([3, 0, 5], [$a->fresh()->stock_on_hand, $b->fresh()->stock_on_hand, $cover->fresh()->stock_on_hand]);
    }
}
