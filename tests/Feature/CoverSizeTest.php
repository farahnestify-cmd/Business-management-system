<?php

namespace Tests\Feature;

use App\Models\Base;
use App\Models\Client;
use App\Models\Cover;
use App\Models\CoverType;
use App\Models\TransactionItem;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CoverSizeTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_base_takes_covers_of_its_own_size(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        CoverType::create(['code' => 'Q', 'name' => 'Q']);
        $b147 = Base::create(['name' => '2 gang lighting', 'line' => '147', 'stock_on_hand' => 10]);
        $b120 = Base::create(['name' => '1 gang lighting', 'line' => '120', 'stock_on_hand' => 10]);
        $black147 = Cover::create(['name' => 'Black Matte', 'line' => 'Q', 'size' => '147', 'finish' => 'Matte', 'stock_on_hand' => 10]);
        $black120 = Cover::create(['name' => 'Black Matte', 'line' => 'Q', 'size' => '120', 'finish' => 'Matte', 'stock_on_hand' => 10]);
        $this->assertTrue($black147->fits($b147));
        $this->assertFalse($black120->fits($b147));
        $this->assertTrue($black120->fits($b120));

        $c = Client::create(['name' => 'Villa', 'type' => 'End User', 'region' => 'West Bank']);
        $id = $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'With Programming',
            'date' => '2026-12-21', 'lines' => [
                ['kind' => 'combo', 'baseId' => $b147->id, 'coverType' => 'Q', 'qty' => 2, 'unitPrice' => 60],
                ['kind' => 'combo', 'baseId' => $b120->id, 'coverType' => 'Q', 'qty' => 1, 'unitPrice' => 40],
            ]])->assertCreated()->json('id');
        $this->postJson("/api/transactions/$id/advance", ['status' => 'Agreement'])->assertOk();
        $l147 = TransactionItem::where('base_id', $b147->id)->first();
        $l120 = TransactionItem::where('base_id', $b120->id)->first();

        $wrong = ['lines' => [['lineId' => $l147->id, 'covers' => [['coverId' => $black120->id, 'qty' => 2]]]]];
        $this->postJson("/api/transactions/$id/colours", $wrong)->assertStatus(422);
        $right = ['lines' => [
            ['lineId' => $l147->id, 'covers' => [['coverId' => $black147->id, 'qty' => 2]]],
            ['lineId' => $l120->id, 'covers' => [['coverId' => $black120->id, 'qty' => 1]]],
        ]];
        $this->postJson("/api/transactions/$id/colours", $right)->assertOk();
        $this->assertSame([$black147->id, $black120->id], [$l147->fresh()->cover_id, $l120->fresh()->cover_id]);
    }

    public function test_one_colour_is_saved_with_a_count_for_each_size(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        // A colour kept before sizes existed becomes the 147 one, and the 120 one is added.
        $old = Cover::create(['name' => 'Black Matte', 'line' => 'Q', 'finish' => 'Matte', 'stock_on_hand' => 9]);
        $this->postJson('/api/cover_sizes', ['id' => $old->id, 'name' => 'Black Matte', 'line' => 'Q', 'finish' => 'Matte',
            'cost' => 2, 'reorderThreshold' => 3, 'stock' => ['120' => 5, '147' => 12]])->assertOk();
        $this->assertSame('147', $old->fresh()->size);
        $this->assertSame(12, (int) $old->fresh()->stock_on_hand);
        $new = Cover::where('size', '120')->first();
        $this->assertSame([5, 'Black Matte', 3], [(int) $new->stock_on_hand, $new->name, (int) $new->reorder_threshold]);

        // Saving again updates both, and renames them together.
        $this->postJson('/api/cover_sizes', ['id' => $new->id, 'name' => 'Black Mat', 'line' => 'Q', 'finish' => 'Matte',
            'stock' => ['120' => 7, '147' => 10]])->assertOk();
        $this->assertSame(2, Cover::where('name', 'Black Mat')->count());
        $this->assertSame([7, 10], [(int) $new->fresh()->stock_on_hand, (int) $old->fresh()->stock_on_hand]);
        $this->assertSame(2, Cover::count());

        // A new colour in one size only.
        $this->postJson('/api/cover_sizes', ['name' => 'Gold Glossy', 'line' => 'Q', 'finish' => 'Glossy', 'stock' => ['120' => null, '147' => 4]])->assertOk();
        $this->assertSame(['147'], Cover::where('name', 'Gold Glossy')->pluck('size')->all());
        $this->postJson('/api/cover_sizes', ['name' => 'X', 'line' => 'Q', 'finish' => 'Glossy', 'stock' => ['120' => null, '147' => null]])->assertStatus(422);
    }

    public function test_a_chosen_colour_can_change_until_it_goes_out_or_to_print(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        CoverType::create(['code' => 'Q', 'name' => 'Q']);
        $base = Base::create(['name' => '2 gang', 'line' => '147', 'stock_on_hand' => 10]);
        $black = Cover::create(['name' => 'Black Matte', 'line' => 'Q', 'size' => '147', 'finish' => 'Matte', 'stock_on_hand' => 10]);
        $white = Cover::create(['name' => 'White Matte', 'line' => 'Q', 'size' => '147', 'finish' => 'Matte', 'stock_on_hand' => 10]);
        $small = Cover::create(['name' => 'White Matte', 'line' => 'Q', 'size' => '120', 'finish' => 'Matte', 'stock_on_hand' => 10]);
        $c = Client::create(['name' => 'Villa', 'type' => 'End User', 'region' => 'West Bank']);
        $id = $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'With Programming',
            'date' => '2026-12-21', 'lines' => [['kind' => 'combo', 'baseId' => $base->id, 'coverType' => 'Q', 'qty' => 2, 'unitPrice' => 60]]])->json('id');
        $this->postJson("/api/transactions/$id/advance", ['status' => 'Agreement'])->assertOk();
        $line = TransactionItem::first();
        $this->postJson("/api/transactions/$id/colours", ['lines' => [['lineId' => $line->id, 'covers' => [['coverId' => $black->id, 'qty' => 2]]]]])->assertOk();

        $this->postJson("/api/transactions/$id/recolour", ['lines' => [['lineId' => $line->id, 'coverId' => $small->id]]])->assertStatus(422);   // wrong size
        $this->postJson("/api/transactions/$id/recolour", ['lines' => [['lineId' => $line->id, 'coverId' => $white->id]]])->assertOk();
        $this->assertSame($white->id, $line->fresh()->cover_id);

        \App\Models\PrintJob::create(['transaction_id' => $id, 'transaction_item_id' => $line->id, 'cover_id' => $white->id, 'qty' => 2, 'status' => 'to_print']);
        $this->postJson("/api/transactions/$id/recolour", ['lines' => [['lineId' => $line->id, 'coverId' => $black->id]]])->assertStatus(422);   // sent to print
    }
}
