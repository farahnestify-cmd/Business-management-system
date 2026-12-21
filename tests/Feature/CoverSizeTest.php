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
}
