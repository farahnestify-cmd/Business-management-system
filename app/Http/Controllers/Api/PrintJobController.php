<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Cover;
use App\Models\PrintJob;
use App\Models\Transaction;
use App\Models\TransactionItem;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * A deal's covers to print. Blank covers leave the shelf when they go to the
 * printer (or a ready printed cover is taken instead); delivery then does not
 * take a cover again for those. A reprint wastes the covers already printed.
 */
class PrintJobController extends Controller
{
    /** Make (or top up) the deal's print list from its base lines whose colour is chosen. */
    public function generate(Transaction $transaction)
    {
        if (! in_array($transaction->status, ['Agreement', 'Invoiced', 'Delivered'], true)) {
            return response()->json(['message' => 'The print list is made once the client has agreed.'], 409);
        }
        $made = 0;
        $noColour = 0;
        DB::transaction(function () use ($transaction, &$made, &$noColour) {
            foreach ($transaction->items()->where('kind', 'combo')->get() as $li) {
                if (! $li->cover_id) {
                    $noColour++;

                    continue;
                }
                $listed = (int) PrintJob::where('transaction_item_id', $li->id)->where('status', '!=', 'wasted')->sum('qty');
                $need = (int) $li->qty - $listed;
                if ($need > 0) {
                    PrintJob::create([
                        'transaction_id' => $transaction->id, 'transaction_item_id' => $li->id, 'cover_id' => $li->cover_id,
                        'qty' => $need, 'item_name' => $li->name, 'status' => 'list', 'created_by' => auth()->id(),
                    ]);
                    $made++;
                }
            }
        });
        if (! $made && $noColour) {
            return response()->json(['message' => 'Choose the cover colours first: the print list is made from them.'], 409);
        }

        return response()->json(['ok' => true, 'made' => $made, 'noColour' => $noColour]);
    }

    /** The room and the icons; on a line still on the list, also how many (the rest becomes a line of its own). */
    public function update(Request $request, PrintJob $printJob)
    {
        $data = $request->validate([
            'room' => 'nullable|string|max:120',
            'note' => 'nullable|string|max:2000',
            'qty' => 'nullable|integer|min:1',
        ]);
        DB::transaction(function () use ($printJob, $data) {
            $printJob->room = $data['room'] ?? null;
            $printJob->note = $data['note'] ?? null;
            if (! empty($data['qty']) && (int) $data['qty'] !== (int) $printJob->qty) {
                if ($printJob->status !== 'list') {
                    throw ValidationException::withMessages(['qty' => 'Only a line still on the print list can change its quantity.']);
                }
                if ($data['qty'] > $printJob->qty) {
                    throw ValidationException::withMessages(['qty' => 'A line can be split, not made larger than the deal.']);
                }
                // The rest stays on the list as its own line, for another design or the printed stock.
                $rest = $printJob->replicate();
                $rest->qty = $printJob->qty - $data['qty'];
                $rest->room = null;
                $rest->note = null;
                $rest->save();
                $printJob->qty = $data['qty'];
            }
            $printJob->save();
        });

        return response()->json(['ok' => true]);
    }

    /**
     * Move lines on: send (from the list to print: the blank covers leave the shelf), printed,
     * stock (a ready printed cover instead of printing), delivered (with the client), reprint
     * (printed wrong or changed: wasted, and back on the list).
     */
    public function move(Request $request)
    {
        $data = $request->validate([
            'ids' => 'required|array|min:1|max:500',
            'ids.*' => 'integer',
            'action' => 'required|in:send,printed,stock,delivered,reprint',
            'readyCoverId' => 'required_if:action,stock|nullable|integer|exists:covers,id',
            'reason' => 'nullable|string|max:500',
            'note' => 'nullable|string|max:2000',
        ]);
        $from = ['send' => ['list'], 'printed' => ['to_print'], 'stock' => ['list'],
            'delivered' => ['printed'], 'reprint' => ['to_print', 'printed', 'delivered']][$data['action']];
        $today = now()->toDateString();

        DB::transaction(function () use ($data, $from, $today) {
            $jobs = PrintJob::whereIn('id', $data['ids'])->lockForUpdate()->get();
            foreach ($jobs as $job) {
                if (! in_array($job->status, $from, true)) {
                    throw ValidationException::withMessages(['ids' => 'Some of these lines are not at that step any more. Refresh and try again.']);
                }
                $line = $job->transaction_item_id ? TransactionItem::lockForUpdate()->find($job->transaction_item_id) : null;

                if ($data['action'] === 'send') {
                    // Sent to print: the blank covers are held for this job (still on the shelf).
                    $cover = Cover::lockForUpdate()->find($job->cover_id);
                    if ($cover) {
                        $held = (int) PrintJob::where('cover_id', $cover->id)->where('status', 'to_print')->sum('qty');
                        if ($cover->stock_on_hand - $held < $job->qty) {
                            throw ValidationException::withMessages(['ids' => 'Only '.max(0, $cover->stock_on_hand - $held).' '.$cover->name.' free on the shelf, '.$job->qty.' needed.']);
                        }
                    }
                    $job->fill(['status' => 'to_print', 'sent_on' => $today]);
                } elseif ($data['action'] === 'printed') {
                    // Printed: now the blank covers leave the shelf.
                    $cover = Cover::lockForUpdate()->find($job->cover_id);
                    if ($cover) {
                        if ($cover->stock_on_hand < $job->qty) {
                            throw ValidationException::withMessages(['ids' => 'Only '.max(0, $cover->stock_on_hand).' '.$cover->name.' on the shelf, '.$job->qty.' needed.']);
                        }
                        $cover->decrement('stock_on_hand', $job->qty);
                    }
                    $line?->increment('cover_prepared', $job->qty);
                    $job->fill(['status' => 'printed', 'printed_on' => $today]);
                } elseif ($data['action'] === 'stock') {
                    $ready = Cover::lockForUpdate()->findOrFail($data['readyCoverId']);
                    if (! $ready->design) {
                        throw ValidationException::withMessages(['readyCoverId' => $ready->name.' is a blank cover, not a printed one.']);
                    }
                    if ($ready->stock_on_hand < $job->qty) {
                        throw ValidationException::withMessages(['readyCoverId' => 'Only '.max(0, $ready->stock_on_hand).' '.$ready->name.' in stock, '.$job->qty.' needed.']);
                    }
                    $ready->decrement('stock_on_hand', $job->qty);
                    $line?->increment('cover_prepared', $job->qty);
                    $job->fill(['status' => 'printed', 'ready_cover_id' => $ready->id, 'printed_on' => $today]);
                } elseif ($data['action'] === 'delivered') {
                    $job->fill(['status' => 'delivered', 'delivered_on' => $today]);
                } elseif ($job->status === 'to_print') {
                    // Not printed yet: nothing is lost, the line simply goes back to the list.
                    $job->fill(['status' => 'list', 'sent_on' => null, 'reprint_reason' => $data['reason'] ?? null, 'note' => $data['note'] ?? $job->note]);
                } else {
                    // Printed wrong or changed: those covers are lost; the same line goes back to print.
                    if ($line && $job->status !== 'delivered') {
                        $line->cover_prepared = max(0, $line->cover_prepared - $job->qty);
                        $line->save();
                    }
                    $again = $job->replicate(['sent_on', 'printed_on', 'delivered_on', 'ready_cover_id']);
                    $again->fill(['status' => 'list', 'reprint_of' => $job->id, 'reprint_reason' => $data['reason'] ?? null,
                        'note' => $data['note'] ?? $job->note, 'created_by' => auth()->id()]);
                    $again->save();
                    $job->fill(['status' => 'wasted', 'reprint_reason' => $data['reason'] ?? null]);
                }
                $job->save();
            }
        });

        return response()->json(['ok' => true]);
    }

    /** Only a line still on the list can come off it (nothing has left the shelf for it). */
    public function destroy(PrintJob $printJob)
    {
        if ($printJob->status !== 'list') {
            return response()->json(['message' => 'This line has been sent to print. Use Reprint if it has to change.'], 409);
        }
        $printJob->delete();

        return response()->json(['ok' => true]);
    }
}
