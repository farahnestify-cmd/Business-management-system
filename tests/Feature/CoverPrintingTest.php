<?php

namespace Tests\Feature;

use App\Models\Base;
use App\Models\Client;
use App\Models\Cover;
use App\Models\CoverType;
use App\Models\PrintJob;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CoverPrintingTest extends TestCase
{
    use RefreshDatabase;

    public function test_covers_go_to_the_printer_once_and_delivery_does_not_take_them_again(): void
    {
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        CoverType::create(['code' => 'S', 'name' => 'Slim']);
        $base = Base::create(['name' => '2 gang lighting', 'line' => 'S', 'stock_on_hand' => 10]);
        $blank = Cover::create(['name' => 'Black S', 'line' => 'S', 'color' => 'Black', 'finish' => 'Glossy', 'stock_on_hand' => 10]);
        $ready = Cover::create(['name' => 'Black S · 2 lights', 'line' => 'S', 'color' => 'Black', 'finish' => 'Glossy', 'stock_on_hand' => 3, 'design' => '2 gang · light, light']);
        $c = Client::create(['name' => 'Villa', 'type' => 'End User', 'region' => 'West Bank']);
        $id = $this->postJson('/api/transactions', ['clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct', 'serviceType' => 'Without Programming',
            'date' => '2026-12-14', 'lines' => [['kind' => 'combo', 'baseId' => $base->id, 'coverId' => $blank->id, 'qty' => 5, 'unitPrice' => 60]]])->json('id');

        // Not before the client agrees.
        $this->postJson("/api/transactions/$id/print_jobs")->assertStatus(409);
        foreach (['Agreement', 'Invoiced'] as $s) {
            $this->postJson("/api/transactions/$id/advance", ['status' => $s])->assertOk();
        }
        $this->postJson("/api/transactions/$id/print_jobs")->assertOk()->assertJsonPath('made', 1);
        $this->postJson("/api/transactions/$id/print_jobs")->assertOk()->assertJsonPath('made', 0);   // already listed
        $job = PrintJob::first();
        $this->assertSame([5, 'list', '2 gang lighting'], [$job->qty, $job->status, $job->item_name]);

        // 2 from the printed stock, 3 to the printer with their icons.
        $this->putJson("/api/print_jobs/{$job->id}", ['qty' => 2, 'room' => 'Kitchen', 'note' => 'light, light'])->assertOk();
        $rest = PrintJob::where('id', '!=', $job->id)->first();
        $this->assertSame(3, $rest->qty);
        $this->postJson('/api/print_jobs/move', ['ids' => [$job->id], 'action' => 'stock', 'readyCoverId' => $blank->id])->assertStatus(422); // blank is not printed
        $this->postJson('/api/print_jobs/move', ['ids' => [$job->id], 'action' => 'stock', 'readyCoverId' => $ready->id])->assertOk();
        $this->putJson("/api/print_jobs/{$rest->id}", ['room' => 'Living', 'note' => 'light, curtain'])->assertOk();
        // Printed straight from the list is refused: it goes to print first.
        $this->postJson('/api/print_jobs/move', ['ids' => [$rest->id], 'action' => 'printed'])->assertStatus(422);
        // Sent to print: the blank covers are held, still on the shelf.
        $this->postJson('/api/print_jobs/move', ['ids' => [$rest->id], 'action' => 'send'])->assertOk();
        $this->assertSame([1, 10, 'to_print'], [$ready->fresh()->stock_on_hand, $blank->fresh()->stock_on_hand, $rest->fresh()->status]);
        $this->deleteJson("/api/print_jobs/{$rest->id}")->assertStatus(409);   // only lines still on the list
        // Printed: now they leave the shelf.
        $this->postJson('/api/print_jobs/move', ['ids' => [$rest->id], 'action' => 'printed'])->assertOk();
        $this->assertSame(7, $blank->fresh()->stock_on_hand);

        // One batch was wrong: reprint wastes it and it goes to print again.
        $this->postJson('/api/print_jobs/move', ['ids' => [$rest->id], 'action' => 'reprint', 'reason' => 'Client changed the scene', 'note' => 'light, scene'])->assertOk();
        $this->assertSame('wasted', $rest->fresh()->status);
        $again = PrintJob::where('reprint_of', $rest->id)->first();
        $this->assertSame(['list', 'light, scene', 3], [$again->status, $again->note, $again->qty]);
        $this->postJson('/api/print_jobs/move', ['ids' => [$again->id], 'action' => 'send'])->assertOk();
        $this->postJson('/api/print_jobs/move', ['ids' => [$again->id], 'action' => 'printed'])->assertOk();
        $this->assertSame(4, $blank->fresh()->stock_on_hand);   // 3 wasted, 3 printed again

        // Delivery takes the bases, and no cover from the shelf: all 5 were prepared.
        $line = Transaction::find($id)->items()->first();
        $this->assertSame(5, $line->cover_prepared);
        $this->postJson("/api/transactions/$id/deliver")->assertOk();
        $this->assertSame([5, 4, 1], [$base->fresh()->stock_on_hand, $blank->fresh()->stock_on_hand, $ready->fresh()->stock_on_hand]);
        $this->assertSame('Delivered', Transaction::find($id)->status);

        // A returned printed cover is the client's, not a blank for the shelf; the base goes back.
        $this->postJson("/api/transactions/$id/returns", ['lineId' => $line->id, 'qty' => 1, 'outcome' => 'replace'])->assertOk();
        $this->assertSame([6, 4], [$base->fresh()->stock_on_hand, $blank->fresh()->stock_on_hand]);
        // ...and goes out again without a new cover.
        $this->postJson("/api/transactions/$id/deliver")->assertOk();
        $this->assertSame([5, 4], [$base->fresh()->stock_on_hand, $blank->fresh()->stock_on_hand]);

        // Only a line still to print can come off the list.
        $this->deleteJson("/api/print_jobs/{$again->id}")->assertStatus(409);
    }

    public function test_delivery_takes_the_bases_and_leaves_the_covers_for_printing(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $base = Base::create(['name' => '1 gang', 'line' => 'Q', 'stock_on_hand' => 4]);
        $cover = Cover::create(['name' => 'White Q', 'line' => 'Q', 'finish' => 'Glossy', 'stock_on_hand' => 4]);
        $c = Client::create(['name' => 'C', 'type' => 'End User', 'region' => 'West Bank']);
        $this->postJson('/api/transactions', ['salesOrder' => true, 'clientId' => $c->id, 'region' => 'West Bank', 'dealType' => 'Direct',
            'serviceType' => 'Without Programming', 'date' => '2026-12-14',
            'lines' => [['kind' => 'combo', 'baseId' => $base->id, 'coverId' => $cover->id, 'qty' => 2, 'unitPrice' => 60]]])->assertCreated();
        $this->assertSame([2, 4], [$base->fresh()->stock_on_hand, $cover->fresh()->stock_on_hand]);
    }
}
