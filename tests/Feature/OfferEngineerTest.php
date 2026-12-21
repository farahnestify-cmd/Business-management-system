<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OfferEngineerTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_partner_offer_keeps_its_engineer_and_title(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $c = Client::create(['name' => 'Galil Smart', 'type' => 'Partner', 'region' => 'West Bank', 'salutation' => 'Mr.']);
        $p = Product::create(['name' => 'Lock', 'category' => 'Door Lock', 'stock_on_hand' => 5]);
        $offer = fn (array $extra) => $this->postJson('/api/transactions', $extra + [
            'clientId' => $c->id, 'region' => 'West Bank', 'serviceType' => 'With Programming', 'date' => '2026-12-21',
            'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 100]],
        ])->assertCreated()->json('id');

        $partner = $offer(['dealType' => 'Partner', 'engineer' => 'Eng. Sami', 'salutation' => 'Ms.']);
        $direct = $offer(['dealType' => 'Direct', 'engineer' => 'Eng. Sami', 'salutation' => 'none']);
        $deals = collect($this->getJson('/api/bootstrap')->json('transactions'))->keyBy('id');
        $this->assertSame(['Eng. Sami', 'Ms.'], [$deals[$partner]['engineer'], $deals[$partner]['salutation']]);
        $this->assertSame(['', 'none'], [$deals[$direct]['engineer'], $deals[$direct]['salutation']]);   // only a partner deal names one
        $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'With Programming',
            'date' => '2026-12-21', 'salutation' => 'Dr.', 'lines' => [['kind' => 'product', 'productId' => $p->id, 'qty' => 1, 'unitPrice' => 100]]])->assertStatus(422);
    }
}
