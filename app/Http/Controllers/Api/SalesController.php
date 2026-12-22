<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Base;
use App\Models\Client;
use App\Models\CompanySetting;
use App\Models\Cover;
use App\Models\CoverType;
use App\Models\Currency;
use App\Models\Delivery;
use App\Models\Milestone;
use App\Models\Payment;
use App\Models\PrintJob;
use App\Models\Product;
use App\Models\Service;
use App\Models\Transaction;
use App\Support\RecycleBin;
use App\Support\Undo;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Quotations and their life: Quotation → Agreement → Invoiced → Delivered.
 * Reference numbers are YYMM + region (W/F) + type (D/P) + two-digit counter.
 */
class SalesController extends Controller
{
    /** Rounding slack when comparing money amounts. */
    private const CENT = 0.005;

    public function store(Request $request)
    {
        $data = $request->validate($this->offerRules() + [
            'paid' => 'nullable|numeric|min:0',
            'method' => 'nullable|in:Cash,Bank Transfer,Cheque',
            'chequeNo' => 'nullable|string|max:60',
            'chequeBank' => 'nullable|string|max:120',
            'chequeDue' => 'nullable|date',
            'projectId' => 'nullable|integer|exists:projects,id',
            'salesOrder' => 'nullable|boolean',
            'applyAdvances' => 'nullable|array|max:20',
            'applyAdvances.*' => 'integer|exists:client_advances,id',
        ]);

        $client = Client::findOrFail($data['clientId']);
        $order = (bool) ($data['salesOrder'] ?? false);
        $items = $this->buildItems($data['lines']);
        $this->requireQuantity($items);
        if ($order) {
            // A sales order is what goes out now: no optional rows, and every cover's colour known.
            $items = array_values(array_filter($items, fn ($i) => $i['qty'] > 0));
            foreach ($items as $i => $item) {
                if ($item['kind'] === 'combo' && ! $item['cover_id']) {
                    throw ValidationException::withMessages(["lines.$i" => 'Choose the cover colour for '.$item['name'].': a sales order is delivered straight away.']);
                }
            }
        }
        $settings = CompanySetting::current();

        $paid = (float) ($data['paid'] ?? 0);
        $total = $this->itemsSubtotal($items, (float) ($data['discountPct'] ?? 0)) * (1 + $settings->vat_pct / 100);
        if ($paid > $total + self::CENT) {
            throw ValidationException::withMessages(['paid' => 'The payment is more than the offer total of $'.number_format($total, 2).'.']);
        }

        $date = Carbon::parse($data['date']);
        $yymm = $date->format('ym');
        [$rc, $tc] = $this->codes($data);
        [$cur, $rate] = $this->currency($data);

        $tx = DB::transaction(function () use ($data, $client, $items, $date, $yymm, $rc, $tc, $settings, $paid, $cur, $rate, $order) {
            $seq = (int) Transaction::where('yymm', $yymm)->lockForUpdate()->max('seq') + 1;
            $tx = Transaction::create([
                // A sales order shares the numbering, marked SO.
                'ref_no' => ($order ? 'SO-' : '').$this->ref($yymm, $rc, $tc, $seq),
                'kind' => $order ? 'order' : 'offer',
                'yymm' => $yymm, 'region_code' => $rc, 'type_code' => $tc, 'seq' => $seq,
                'client_id' => $client->id, 'client_name' => $client->name, 'client_type' => $client->type,
                'region' => $data['region'], 'service_type' => $data['serviceType'],
                // A sales order skips the quotation: it is sold (invoiced) the day it is written.
                'status' => $order ? 'Invoiced' : 'Quotation',
                'agreement_date' => $order ? $date->toDateString() : null,
                'invoice_date' => $order ? $date->toDateString() : null,
                'vat_pct' => $settings->vat_pct,
                'currency' => $cur, 'fx_rate' => $rate,
                'discount_pct' => (float) ($data['discountPct'] ?? 0),
                'quotation_date' => $date->toDateString(),
                'due_date' => $data['dueDate'] ?? null,
                'site' => $data['site'] ?? null,
                'table_title' => $data['tableTitle'] ?? null,
                'salutation' => $data['salutation'] ?? null,
                'engineer' => ($data['dealType'] ?? '') === 'Partner' ? ($data['engineer'] ?? null) : null,
                'sold_by' => $data['soldBy'] ?? null,
                'warranty_months' => $data['warrantyMonths'] ?? null,
                'created_by' => auth()->id(),
                'set_id' => $data['setId'] ?? null,
                'project_id' => $data['projectId'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
            $tx->items()->createMany($items);
            $stages = $this->saveMilestones($tx, $data['milestones'] ?? []);
            if ($paid > 0) {
                $payment = $tx->payments()->create([
                    'date' => $date->toDateString(), 'amount' => $paid,
                    'method' => $data['method'] ?? 'Cash', 'type' => 'Down Payment',
                ] + Payment::chequeFields($data));
                // A deposit taken with the offer settles the first stage when it is that stage's amount.
                $first = $stages[0] ?? null;
                if ($first && abs($first->amount - $paid) <= self::CENT) {
                    $first->update(['payment_id' => $payment->id]);
                    $payment->update(['type' => $first->label]);
                }
            }
            // Money the client paid before this deal was written goes onto it.
            foreach ($data['applyAdvances'] ?? [] as $advanceId) {
                AdvanceController::applyTo(\App\Models\ClientAdvance::lockForUpdate()->findOrFail($advanceId), $tx->fresh());
            }

            return $tx;
        });

        // ...and goes out straight away: what is in stock is delivered now, the rest waits on To deliver.
        if ($order) {
            try {
                $out = $this->deliver($tx)->getData(true);
            } catch (ValidationException) {
                $out = ['complete' => false, 'delivered' => [], 'waiting' => $tx->items()->get()->map(fn ($li) => ['name' => $li->name, 'qty' => $li->qty])->all()];
            }

            return response()->json(['id' => (string) $tx->id, 'refNo' => $tx->ref_no, 'complete' => $out['complete'] ?? false,
                'delivered' => $out['delivered'] ?? [], 'waiting' => $out['waiting'] ?? []], 201);
        }

        return response()->json(['id' => (string) $tx->id, 'refNo' => $tx->ref_no], 201);
    }

    /**
     * Edit a quotation. Once it becomes an agreement the stock is reserved and
     * the paperwork is signed, so it can no longer change.
     */
    public function update(Request $request, Transaction $transaction)
    {
        if ($transaction->status !== 'Quotation') {
            return response()->json(['message' => 'Only quotations can be edited. This deal is already '.strtolower($transaction->status).'.'], 409);
        }
        $data = $request->validate($this->offerRules());
        $client = Client::findOrFail($data['clientId']);
        $items = $this->buildItems($data['lines']);
        $this->requireQuantity($items);

        $total = $this->itemsSubtotal($items, (float) ($data['discountPct'] ?? 0)) * (1 + $transaction->vat_pct / 100);
        $paid = $transaction->paid();
        if ($paid > $total + self::CENT) {
            throw ValidationException::withMessages(['lines' => 'The new total ($'.number_format($total, 2).') is less than the $'.number_format($paid, 2).' already paid. Delete or refund a payment first.']);
        }

        [$rc, $tc] = $this->codes($data);
        [$cur, $rate] = $this->currency($data, $paid > 0 ? $transaction : null);
        DB::transaction(function () use ($transaction, $data, $client, $items, $rc, $tc, $cur, $rate) {
            // The counter and month stay, so the reference keeps its place in the sequence. Once an
            // offer has versions its reference is what ties them together, so it no longer changes.
            $hasVersions = $transaction->version > 1 || $transaction->versions()->count() > 1;
            $transaction->update([
                'ref_no' => $hasVersions ? $transaction->ref_no : $this->ref($transaction->yymm, $rc, $tc, $transaction->seq),
                'region_code' => $rc, 'type_code' => $tc,
                'client_id' => $client->id, 'client_name' => $client->name, 'client_type' => $client->type,
                'region' => $data['region'], 'service_type' => $data['serviceType'],
                'currency' => $cur, 'fx_rate' => $rate,
                'discount_pct' => (float) ($data['discountPct'] ?? 0),
                'quotation_date' => Carbon::parse($data['date'])->toDateString(),
                'due_date' => $data['dueDate'] ?? null,
                'site' => $data['site'] ?? null,
                'table_title' => $data['tableTitle'] ?? null,
                'salutation' => $data['salutation'] ?? null,
                'engineer' => ($data['dealType'] ?? '') === 'Partner' ? ($data['engineer'] ?? null) : null,
                'sold_by' => $data['soldBy'] ?? null,
                'warranty_months' => $data['warrantyMonths'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
            $transaction->items()->get()->each->delete(); // one by one, so undo sees each line
            $transaction->items()->createMany($items);
            // Paid stages are history and stay; the open ones are replaced by what was sent.
            $transaction->milestones()->whereNull('payment_id')->get()->each->delete();
            $this->saveMilestones($transaction, $data['milestones'] ?? [], (int) $transaction->milestones()->max('position') + 1);
        });

        return response()->json(['id' => (string) $transaction->id, 'refNo' => $transaction->ref_no]);
    }

    /**
     * The client asks for changes: the offer is read again as a new version
     * (2611WD04-V2). The earlier versions stay as they were; money already
     * taken moves to the new version, since it is the same job.
     */
    public function revise(Request $request, Transaction $transaction)
    {
        if ($transaction->status !== 'Quotation') {
            return response()->json(['message' => 'Only a quotation can be revised.'], 409);
        }
        $data = $request->validate($this->offerRules());
        $client = Client::findOrFail($data['clientId']);
        $items = $this->buildItems($data['lines']);
        $this->requireQuantity($items);

        $tx = DB::transaction(function () use ($transaction, $data, $client, $items) {
            $src = Transaction::lockForUpdate()->findOrFail($transaction->id);
            $root = $src->rootRef();
            $version = (int) $src->versions()->lockForUpdate()->max('version') + 1;
            $vat = $src->vat_pct;

            $paid = $src->paid();
            // Money already taken moves to the new version, so it stays in the same currency.
            [$cur, $rate] = $this->currency($data, $paid > 0 ? $src : null);
            $total = $this->itemsSubtotal($items, (float) ($data['discountPct'] ?? 0)) * (1 + $vat / 100);
            if ($paid > $total + self::CENT) {
                throw ValidationException::withMessages(['lines' => 'The new total ($'.number_format($total, 2).') is less than the $'.number_format($paid, 2).' already paid on this offer.']);
            }

            $new = Transaction::create([
                'ref_no' => $root.'-V'.$version, 'root_ref' => $root, 'version' => $version,
                'yymm' => $src->yymm, 'region_code' => $src->region_code, 'type_code' => $src->type_code, 'seq' => $src->seq,
                'client_id' => $client->id, 'client_name' => $client->name, 'client_type' => $client->type,
                'region' => $data['region'], 'service_type' => $data['serviceType'], 'status' => 'Quotation',
                'vat_pct' => $vat,
                'currency' => $cur, 'fx_rate' => $rate,
                'discount_pct' => (float) ($data['discountPct'] ?? 0),
                'quotation_date' => Carbon::parse($data['date'])->toDateString(),
                'due_date' => $data['dueDate'] ?? null,
                'site' => $data['site'] ?? null,
                'table_title' => $data['tableTitle'] ?? null,
                'salutation' => $data['salutation'] ?? null,
                'engineer' => ($data['dealType'] ?? '') === 'Partner' ? ($data['engineer'] ?? null) : null,
                'sold_by' => $data['soldBy'] ?? null,
                'warranty_months' => $data['warrantyMonths'] ?? null,
                'notes' => $data['notes'] ?? null,
                'created_by' => auth()->id(),
                'set_id' => $data['setId'] ?? $src->set_id,
                'project_id' => $src->project_id,
            ]);
            $new->items()->createMany($items);

            // Money and the stages it paid follow the job to its newest version.
            $src->payments()->get()->each->update(['transaction_id' => $new->id]);
            $src->milestones()->whereNotNull('payment_id')->get()->each->update(['transaction_id' => $new->id]);
            $this->saveMilestones($new, $data['milestones'] ?? [], (int) $new->milestones()->max('position') + 1);

            return $new;
        });

        return response()->json(['id' => (string) $tx->id, 'refNo' => $tx->ref_no], 201);
    }

    public function pay(Request $request, Transaction $transaction)
    {
        $data = $request->validate([
            'amount' => 'required|numeric|gt:0',
            'method' => 'required|in:Cash,Bank Transfer,Cheque',
            'date' => 'nullable|date',
            'note' => 'nullable|string|max:255',
        ] + Payment::CHEQUE_RULES);
        if ($transaction->status === 'Cancelled') {
            return response()->json(['message' => 'This deal is cancelled.'], 409);
        }

        return DB::transaction(function () use ($transaction, $data) {
            // Lock the deal so two quick clicks cannot both pass the balance check.
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            $balance = $tx->total() - $tx->paid();
            if ($data['amount'] > $balance + self::CENT) {
                throw ValidationException::withMessages(['amount' => $balance > self::CENT
                    ? 'That is more than the $'.number_format($balance, 2).' still owed on this deal.'
                    : 'This deal is already paid in full.']);
            }

            $payment = $tx->payments()->create([
                'date' => $data['date'] ?? now()->toDateString(),
                'amount' => $data['amount'],
                'method' => $data['method'],
                'type' => $tx->payments()->exists() ? 'Balance Payment' : 'Down Payment',
                'note' => $data['note'] ?? null,
            ] + Payment::chequeFields($data));

            return response()->json(['ok' => true, 'undo' => Undo::offer('payment', ['payment_id' => $payment->id])]);
        });
    }

    /**
     * Money handed back to the client: everything paid on a cancelled deal, or
     * whatever was paid beyond the total on a live one. Stored as a negative payment.
     */
    public function refund(Request $request, Transaction $transaction)
    {
        $data = $request->validate([
            'amount' => 'required|numeric|gt:0',
            'method' => 'required|in:Cash,Bank Transfer,Cheque',
            'date' => 'nullable|date',
        ]);

        return DB::transaction(function () use ($transaction, $data) {
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            $paid = $tx->paid();
            $refundable = $tx->status === 'Cancelled' ? $paid : $paid - $tx->total();
            if ($refundable <= self::CENT) {
                throw ValidationException::withMessages(['amount' => 'Nothing is owed back to the client on this deal.']);
            }
            if ($data['amount'] > $refundable + self::CENT) {
                throw ValidationException::withMessages(['amount' => 'Only $'.number_format($refundable, 2).' is owed back to the client.']);
            }

            $payment = $tx->payments()->create([
                'date' => $data['date'] ?? now()->toDateString(),
                'amount' => -$data['amount'],
                'method' => $data['method'],
                'type' => 'Refund',
            ]);

            return response()->json(['ok' => true, 'undo' => Undo::offer('payment', ['payment_id' => $payment->id])]);
        });
    }

    /** Record the payment for one stage of the schedule. */
    public function payMilestone(Request $request, Transaction $transaction, Milestone $milestone)
    {
        $data = $request->validate([
            'method' => 'required|in:Cash,Bank Transfer,Cheque',
            'date' => 'nullable|date',
        ] + Payment::CHEQUE_RULES);
        abort_unless($milestone->transaction_id === $transaction->id, 404);

        return DB::transaction(function () use ($transaction, $milestone, $data) {
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            $stage = Milestone::lockForUpdate()->findOrFail($milestone->id);
            if ($tx->status === 'Cancelled') {
                return response()->json(['message' => 'This deal is cancelled.'], 409);
            }
            if ($stage->payment_id) {
                return response()->json(['message' => 'This stage is already paid.'], 409);
            }
            $balance = $tx->total() - $tx->paid();
            if ($stage->amount > $balance + self::CENT) {
                throw ValidationException::withMessages(['amount' => 'This stage is $'.number_format($stage->amount, 2)
                    .' but only $'.number_format(max(0, $balance), 2).' is still owed. Record the remaining amount as a normal payment instead.']);
            }

            $payment = $tx->payments()->create([
                'date' => $data['date'] ?? now()->toDateString(),
                'amount' => $stage->amount,
                'method' => $data['method'],
                'type' => $stage->label,
            ] + Payment::chequeFields($data));
            $stage->update(['payment_id' => $payment->id]);

            return response()->json(['ok' => true, 'undo' => Undo::offer('payment', ['payment_id' => $payment->id])]);
        });
    }

    /** Remove a payment that was recorded by mistake (owner only). */
    /**
     * A cheque's details (number, bank, date it can be cashed) and where it stands:
     * in hand, deposited, cleared, or bounced. A bounced cheque stops counting as paid,
     * so the client owes that money again, and a payment stage it paid is due again.
     */
    public function cheque(Request $request, Payment $payment)
    {
        $data = $request->validate(Payment::CHEQUE_RULES + ['status' => 'nullable|in:'.implode(',', Payment::CHEQUE_STATES)]);
        $user = $request->user();
        if ($payment->method !== 'Cheque') {
            return response()->json(['message' => 'This payment was not made by cheque.'], 409);
        }
        $statusChange = array_key_exists('status', $data) && $data['status'] && $data['status'] !== $payment->cheque_status;
        // Details are kept by whoever takes payments; where a cheque stands is the money side's.
        if ($statusChange ? ! $user->hasAccess('money', 2) : ! ($user->hasAccess('sales', 2) || $user->hasAccess('money', 2))) {
            return response()->json(['message' => $statusChange ? 'Only an account that can change money can mark cheques deposited, cleared or bounced.' : 'Your account cannot change payments.'], 403);
        }

        DB::transaction(function () use ($payment, $data, $statusChange) {
            foreach (['chequeNo' => 'cheque_no', 'chequeBank' => 'cheque_bank', 'chequeDue' => 'cheque_due'] as $key => $col) {
                if (array_key_exists($key, $data)) {
                    $payment->{$col} = $data[$key];
                }
            }
            if ($statusChange) {
                $payment->cheque_status = $data['status'];
                $payment->cheque_status_date = now()->toDateString();
                if ($data['status'] === 'bounced') {
                    Milestone::where('payment_id', $payment->id)->get()->each->update(['payment_id' => null]);
                }
            }
            $payment->cheque_status ??= 'received';
            $payment->save();
        });

        return response()->json(['ok' => true, 'payment' => $payment->fresh()->toApi()]);
    }

    /** The offer's warranty: how many months, and from which date (both can be left to the defaults). */
    public function warranty(Request $request, Transaction $transaction)
    {
        $data = $request->validate(['months' => 'nullable|integer|min:0|max:240', 'start' => 'nullable|date']);
        $transaction->versions()->get()->push($transaction)->unique('id')->each->update([
            'warranty_months' => $data['months'] ?? null,
            'warranty_start' => $data['start'] ?? null,
        ]);

        return response()->json(['ok' => true]);
    }

    public function destroyPayment(Payment $payment)
    {
        DB::transaction(fn () => RecycleBin::trash('payment', $payment, '$'.number_format((float) $payment->amount, 2).' '.$payment->type));

        return response()->json(['ok' => true, 'undo' => RecycleBin::$lastUndo]);
    }

    public function advance(Request $request, Transaction $transaction)
    {
        $data = $request->validate([
            'status' => 'required|in:Agreement,Invoiced,Delivered,Cancelled',
            // A cancellation always says why; it is kept on the deal with who did it and when.
            'reason' => 'required_if:status,Cancelled|nullable|string|max:500',
        ]);
        $next = $data['status'];
        $reason = trim((string) ($data['reason'] ?? ''));
        if ($next === 'Delivered') {
            return $this->deliver($transaction);
        }

        return DB::transaction(function () use ($transaction, $next, $reason) {
            // Locked so a double click cannot run the stage change twice.
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            if (! in_array($next, Transaction::NEXT[$tx->status] ?? [], true)) {
                return response()->json(['message' => "A deal in {$tx->status} cannot move to $next."], 409);
            }
            if ($next === 'Cancelled' && $tx->items->sum('delivered_qty') > 0) {
                return response()->json(['message' => 'Part of this deal has already been delivered, so it cannot be cancelled.'], 409);
            }

            $today = now()->toDateString();
            $before = ['status' => $tx->status, 'agreement_date' => optional($tx->agreement_date)->toDateString() ?? $tx->agreement_date,
                'invoice_date' => optional($tx->invoice_date)->toDateString() ?? $tx->invoice_date,
                'cancelled_by' => null, 'cancelled_at' => null, 'cancel_reason' => null];
            $tx->status = $next;
            $closed = 0;
            $reopen = [];
            if ($next === 'Agreement') {
                $tx->agreement_date = $today;
                // Only one version can become the deal; the other quotations for the same job close.
                $siblings = $tx->versions()->where('id', '!=', $tx->id)->where('status', 'Quotation');
                $reopen = $siblings->pluck('id')->all();
                $others = $siblings->get();
                $others->each->update(['status' => 'Cancelled', 'cancelled_by' => auth()->id(), 'cancelled_at' => now(),
                    'cancel_reason' => 'Another version ('.$tx->ref_no.') was confirmed.']);
                $closed = $others->count();
            }
            if ($next === 'Invoiced') {
                $tx->invoice_date = $today;
            }
            if ($next === 'Cancelled') {
                $tx->cancelled_by = auth()->id();
                $tx->cancelled_at = now();
                $tx->cancel_reason = $reason;
            }
            $tx->save();

            return response()->json(['ok' => true, 'closedVersions' => $closed,
                'undo' => Undo::offer('advance', ['tx_id' => $tx->id, 'after' => $next, 'before' => $before, 'reopen' => $reopen])]);
        });
    }

    /**
     * Hand over whatever is on the shelf. Lines that are short are delivered
     * in part and the rest waits for stock; the deal becomes Delivered only
     * once every line is complete. Can be called again as stock arrives.
     */
    public function deliver(Transaction $transaction)
    {
        return DB::transaction(function () use ($transaction) {
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            if ($tx->status !== 'Invoiced') {
                return response()->json(['message' => "A deal in {$tx->status} cannot be delivered. Invoice it first."], 409);
            }

            $stock = [];
            $load = function (string $class, $id) use (&$stock) {
                $key = $class.':'.$id;
                if (! array_key_exists($key, $stock)) {
                    $stock[$key] = $id ? $class::lockForUpdate()->find($id) : null;
                }

                return $stock[$key];
            };

            // Optionally only some lines, and how many of each: [{lineId, qty}] (the rest keeps waiting).
            $only = null;
            if (is_array(request()->input('deliverLines'))) {
                $only = [];
                foreach (request()->input('deliverLines') as $row) {
                    if (isset($row['lineId'], $row['qty']) && (int) $row['qty'] > 0) {
                        $only[(int) $row['lineId']] = (int) $row['qty'];
                    }
                }
                if (! $only) {
                    throw ValidationException::withMessages(['deliverLines' => 'Choose at least one item to deliver.']);
                }
            }

            $handed = [];
            $waiting = [];
            $round = [];
            foreach ($tx->items as $li) {
                $left = $li->remaining();
                if ($left === 0) {
                    continue;
                }
                if ($only !== null) {
                    if (! isset($only[$li->id])) {
                        $waiting[] = ['name' => $li->name, 'qty' => $left];

                        continue;
                    }
                    $want = min($left, $only[$li->id]);
                }
                if ($li->needsColour()) {
                    $waiting[] = ['name' => $li->name.' (choose the cover colours first)', 'qty' => $left];

                    continue;
                }
                $bases = $li->kind === 'combo'
                    ? array_filter([$load(Base::class, $li->base_id), $load(Base::class, $li->base2_id)])
                    : array_filter([$load(Product::class, $li->product_id)]);
                // The covers do not go out with the bases: they are printed for the client and
                // handed over through the print list (they leave the shelf when printed).
                $limits = array_map(fn ($m) => max(0, $m->stock_on_hand), $bases);
                $take = $limits ? min($only !== null ? $want : $left, ...$limits) : 0;

                if ($take > 0) {
                    foreach ($bases as $m) {
                        $m->stock_on_hand -= $take;
                    }
                    $li->delivered_qty += $take;
                    $li->save();
                    $round[] = Delivery::create([
                        'transaction_id' => $tx->id, 'transaction_item_id' => $li->id, 'qty' => $take,
                        'cover_qty' => $li->kind === 'combo' ? 0 : null,
                        'delivered_on' => now()->toDateString(), 'user_id' => auth()->id(),
                    ]);
                    $handed[] = ['name' => $li->name, 'qty' => $take];
                }
                if ($left - $take > 0) {
                    $waiting[] = ['name' => $li->name, 'qty' => $left - $take];
                }
            }

            if (! $handed) {
                throw ValidationException::withMessages(['status' => 'Nothing to deliver yet: none of the remaining items are in stock.']);
            }
            foreach (array_filter($stock) as $m) {
                $m->save();
            }

            $complete = ! $waiting;
            if ($complete) {
                $tx->status = 'Delivered';
                $tx->delivered_date = now()->toDateString();
                $tx->save();
            }

            return response()->json(['ok' => true, 'complete' => $complete, 'delivered' => $handed, 'waiting' => $waiting,
                'undo' => Undo::offer('deliver', ['tx_id' => $tx->id, 'delivery_ids' => array_map(fn ($d) => $d->id, $round)])]);
        });
    }

    /**
     * Something delivered comes back. "replace": it goes out again later (faulty unit,
     * wrong colour), so the deal waits for it. "remove": the client does not keep it,
     * so it also comes off the invoice. Either way it is back in stock and in the log.
     */
    public function returnItem(Request $request, Transaction $transaction)
    {
        // One row or several: {lineId, qty, outcome} or items: [{...}, {...}], with one note for all.
        $data = $request->validate([
            'items' => 'nullable|array|min:1|max:50',
            'items.*.lineId' => 'required|integer',
            'items.*.qty' => 'required|integer|min:1',
            'items.*.outcome' => 'required|in:replace,remove',
            'lineId' => 'required_without:items|integer',
            'qty' => 'required_without:items|integer|min:1',
            'outcome' => 'required_without:items|in:replace,remove',
            'note' => 'nullable|string|max:500',
        ]);
        $rows = $data['items'] ?? [['lineId' => $data['lineId'], 'qty' => $data['qty'], 'outcome' => $data['outcome']]];

        return DB::transaction(function () use ($transaction, $data, $rows) {
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            $this->requireDeliveryStage($tx);
            $this->keepOriginalQuote($tx);
            $lines = $tx->items()->lockForUpdate()->get()->keyBy('id');

            foreach ($rows as $i => $row) {
                $li = $lines->get($row['lineId']);
                if (! $li || $li->kind === 'service') {
                    throw ValidationException::withMessages(["items.$i.lineId" => 'Choose an item that was delivered.']);
                }
                // Checked against what is left after the rows before it, so the same item twice cannot over-return.
                if ($row['qty'] > $li->delivered_qty) {
                    throw ValidationException::withMessages(["items.$i.qty" => 'Only '.$li->delivered_qty.' of '.$li->name.' is with the client.']);
                }
                // The bases come back to the shelf; covers are the client's printed ones and do not.
                foreach ($this->stockParts($li) as $m) {
                    $m->stock_on_hand += $row['qty'];
                    $m->save();
                }
                $li->delivered_qty -= $row['qty'];
                if ($row['outcome'] === 'remove') {
                    $li->qty -= $row['qty'];
                }
                $li->save();

                Delivery::create([
                    'transaction_id' => $tx->id, 'transaction_item_id' => $li->id, 'qty' => $row['qty'], 'type' => 'return',
                    'note' => trim(($row['outcome'] === 'remove' ? 'Taken off the deal' : 'To be replaced').'. '.($data['note'] ?? '')),
                    'delivered_on' => now()->toDateString(), 'user_id' => auth()->id(),
                ]);
            }
            $this->settleDeliveryStage($tx->fresh('items'));

            return response()->json(['ok' => true, 'returned' => count($rows)]);
        });
    }

    /**
     * Items the offer did not list go out on this deal: each is added as a new line
     * (at the price given, which may be 0 for something given free) and handed over
     * from stock straight away. What is not in stock waits on the To deliver list.
     */
    public function deliverExtra(Request $request, Transaction $transaction)
    {
        $rowRules = [
            'kind' => 'in:product,combo',
            'productId' => 'nullable|integer',
            'baseId' => 'nullable|integer',
            'coverId' => 'nullable|integer',
            'qty' => 'integer|min:1',
            'unitPrice' => 'numeric|min:0',
        ];
        $rules = ['items' => 'nullable|array|min:1|max:50', 'note' => 'nullable|string|max:500'];
        foreach ($rowRules as $k => $r) {
            $rules["items.*.$k"] = (str_ends_with($k, 'Id') ? '' : 'required|').$r;
            $rules[$k] = (str_ends_with($k, 'Id') ? '' : 'required_without:items|').$r;
        }
        $data = $request->validate($rules);
        $rows = $data['items'] ?? [array_intersect_key($data, $rowRules)];

        return DB::transaction(function () use ($transaction, $data, $rows) {
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            $this->requireDeliveryStage($tx);
            $this->keepOriginalQuote($tx);
            $delivered = 0;
            $waiting = 0;

            foreach ($rows as $row) {
                if ($row['kind'] === 'combo' && empty($row['coverId'])) {
                    throw ValidationException::withMessages(['items' => 'Choose the cover colour of each base that goes out.']);
                }
                [$item] = $this->buildItems([$row + ['standardPrice' => $row['unitPrice']]]);
                // The same item at the same price joins the row already on the deal instead of a second row.
                $li = $tx->items()->lockForUpdate()->get()->first(fn ($x) => $x->kind === $item['kind']
                    && (int) $x->product_id === (int) ($item['product_id'] ?? 0) && (int) $x->base_id === (int) ($item['base_id'] ?? 0)
                    && (int) $x->base2_id === (int) ($item['base2_id'] ?? 0)
                    && (int) $x->cover_id === (int) ($item['cover_id'] ?? 0) && abs($x->unit_price - $item['unit_price']) < 0.005);
                if ($li) {
                    $li->qty += $item['qty'];
                    $li->save();
                } else {
                    $li = $tx->items()->create($item);
                }

                $parts = $this->stockParts($li);
                $take = $parts ? min($item['qty'], ...array_map(fn ($m) => max(0, $m->stock_on_hand), $parts)) : 0;
                if ($take > 0) {
                    foreach ($parts as $m) {
                        $m->stock_on_hand -= $take;
                        $m->save();
                    }
                    $li->update(['delivered_qty' => $li->delivered_qty + $take]);
                    Delivery::create([
                        'transaction_id' => $tx->id, 'transaction_item_id' => $li->id, 'qty' => $take, 'type' => 'out',
                        'note' => trim('Extra item, not on the offer. '.($data['note'] ?? '')),
                        'delivered_on' => now()->toDateString(), 'user_id' => auth()->id(),
                    ]);
                }
                $delivered += $take;
                $waiting += $item['qty'] - $take;
            }
            $this->settleDeliveryStage($tx->fresh('items'));

            return response()->json(['ok' => true, 'delivered' => $delivered, 'waiting' => $waiting]);
        });
    }

    /**
     * Once the client agrees: each base line sold with a cover type gets its colours,
     * split into one line per colour (same price), so stock is reserved and delivered
     * per colour. A line's colours must add up to its quantity.
     */
    /**
     * A colour already chosen changes to another (same type and size), as long as
     * nothing of that line has gone out and its covers were not sent to print.
     */
    public function recolour(Request $request, Transaction $transaction)
    {
        $data = $request->validate([
            'lines' => 'required|array|min:1|max:100',
            'lines.*.lineId' => 'required|integer',
            'lines.*.coverId' => 'required|integer|exists:covers,id',
        ]);

        return DB::transaction(function () use ($transaction, $data) {
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            if (! in_array($tx->status, ['Agreement', 'Invoiced'], true)) {
                return response()->json(['message' => 'Colours change while the deal is agreed and not yet delivered.'], 409);
            }
            $changed = 0;
            foreach ($data['lines'] as $i => $row) {
                $li = $tx->items()->lockForUpdate()->find($row['lineId']);
                if (! $li || $li->kind !== 'combo' || ! $li->cover_id) {
                    throw ValidationException::withMessages(["lines.$i" => 'That line has no colour to change.']);
                }
                if ((int) $row['coverId'] === (int) $li->cover_id) {
                    continue;
                }
                if ($li->delivered_qty > 0) {
                    throw ValidationException::withMessages(["lines.$i" => $li->name.' has already gone out in its colour.']);
                }
                if ((int) $li->cover_prepared > 0 || PrintJob::where('transaction_item_id', $li->id)->where('status', '!=', 'list')->exists()) {
                    throw ValidationException::withMessages(["lines.$i" => 'The covers for '.$li->name.' were already sent to print.']);
                }
                $cover = Cover::find($row['coverId']);
                if ($li->cover_type && $cover->line && $cover->line !== $li->cover_type) {
                    throw ValidationException::withMessages(["lines.$i" => $cover->name.' is not a '.$li->cover_type.' cover.']);
                }
                if (! $cover->fits(Base::find($li->base_id))) {
                    throw ValidationException::withMessages(["lines.$i" => $cover->name.' ('.$cover->size.') does not fit '.$li->name.'.']);
                }
                $li->cover_id = $cover->id;
                $li->save();
                PrintJob::where('transaction_item_id', $li->id)->where('status', 'list')->get()->each->update(['cover_id' => $cover->id]);
                $changed++;
            }

            return response()->json(['ok' => true, 'changed' => $changed]);
        });
    }

    public function chooseColours(Request $request, Transaction $transaction)
    {
        $data = $request->validate([
            'lines' => 'required|array|min:1|max:100',
            'lines.*.lineId' => 'required|integer',
            'lines.*.covers' => 'required|array|min:1|max:30',
            'lines.*.covers.*.coverId' => 'required|integer',
            'lines.*.covers.*.qty' => 'required|integer|min:1',
        ]);

        return DB::transaction(function () use ($transaction, $data) {
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            if (! in_array($tx->status, ['Agreement', 'Invoiced'], true)) {
                return response()->json(['message' => 'Cover colours are chosen once the client has agreed.'], 409);
            }
            foreach ($data['lines'] as $i => $row) {
                $li = $tx->items()->lockForUpdate()->find($row['lineId']);
                if (! $li || ! $li->needsColour() || $li->delivered_qty > 0) {
                    throw ValidationException::withMessages(["lines.$i" => 'That line already has its colours.']);
                }
                $total = array_sum(array_column($row['covers'], 'qty'));
                if ($total !== (int) $li->qty) {
                    throw ValidationException::withMessages(["lines.$i" => 'The colours for '.$li->name.' add up to '.$total.', not '.$li->qty.'.']);
                }
                $base = Base::find($li->base_id);
                $base2 = $li->base2_id ? Base::find($li->base2_id) : null;
                foreach (array_values($row['covers']) as $k => $c) {
                    $cover = Cover::find($c['coverId']);
                    if (! $cover || ($li->cover_type && $cover->line && $cover->line !== $li->cover_type)) {
                        throw ValidationException::withMessages(["lines.$i" => 'Choose '.($li->cover_type ?: '').' covers for '.$li->name.'.']);
                    }
                    if (! $cover->fits($base)) {
                        throw ValidationException::withMessages(["lines.$i" => $cover->name.' ('.$cover->size.') does not fit '.$li->name.'.']);
                    }
                    $target = $k === 0 ? $li : $li->replicate();
                    $target->cover_id = $cover->id;
                    $target->qty = $c['qty'];
                    $target->cost_snapshot = (float) ($base?->cost ?? 0) + (float) ($base2?->cost ?? 0) + (float) $cover->cost;
                    $target->save();
                }
            }

            return response()->json(['ok' => true]);
        });
    }

    /** Keeps the quotation as agreed, once, before returns or extra items change the lines. */
    private function keepOriginalQuote(Transaction $tx): void
    {
        if ($tx->quote_snapshot === null) {
            $tx->quote_snapshot = json_encode($tx->items()->get()->map->toApi()->values());
            $tx->save();
        }
    }

    private function requireDeliveryStage(Transaction $tx): void
    {
        if (! in_array($tx->status, ['Invoiced', 'Delivered'], true)) {
            abort(response()->json(['message' => 'Returns and extra items are recorded once the deal is invoiced.'], 409));
        }
    }

    /** The stock records a line draws on, locked: the product, or the base and the cover. */
    private function stockParts($li): array
    {
        // Bases and products only: covers leave the shelf when they are printed, not with the delivery.
        $parts = $li->kind === 'combo'
            ? [Base::lockForUpdate()->find($li->base_id), $li->base2_id ? Base::lockForUpdate()->find($li->base2_id) : null]
            : [Product::lockForUpdate()->find($li->product_id)];

        return array_values(array_filter($parts));
    }

    /** Delivered once nothing is waiting; back to Invoiced while something still has to go out. */
    private function settleDeliveryStage(Transaction $tx): void
    {
        $waiting = $tx->items->sum(fn ($li) => $li->remaining());
        if ($waiting > 0 && $tx->status === 'Delivered') {
            $tx->update(['status' => 'Invoiced', 'delivered_date' => null]);
        } elseif ($waiting === 0 && $tx->status === 'Invoiced' && $tx->items->sum('delivered_qty') > 0) {
            $tx->update(['status' => 'Delivered', 'delivered_date' => now()->toDateString()]);
        }
    }

    /** @return Milestone[] */
    /**
     * The payment schedule of a deal, changed on its own (the offer itself is not edited).
     * Stages already paid stay as they are; the open ones are replaced by what was sent.
     */
    public function schedule(Request $request, Transaction $transaction)
    {
        $data = $request->validate([
            'milestones' => 'present|array|max:20',
            'milestones.*.label' => 'nullable|string|max:120',
            'milestones.*.amount' => 'required|numeric|gt:0',
            'milestones.*.dueDate' => 'nullable|date',
        ]);
        if ($transaction->status === 'Cancelled') {
            return response()->json(['message' => 'A cancelled deal has no payment schedule.'], 409);
        }
        $paidStages = (float) $transaction->milestones()->whereNotNull('payment_id')->sum('amount');
        $planned = $paidStages + array_sum(array_map(fn ($m) => (float) $m['amount'], $data['milestones']));
        $total = $transaction->total();
        if ($planned > $total + self::CENT) {
            throw ValidationException::withMessages(['milestones' => 'The stages add up to '.number_format($planned, 2).', more than the deal\'s total of '.number_format($total, 2).'.']);
        }
        DB::transaction(function () use ($transaction, $data) {
            $transaction->milestones()->whereNull('payment_id')->get()->each->delete();
            $this->saveMilestones($transaction, $data['milestones'], (int) $transaction->milestones()->max('position') + 1);
        });

        return response()->json(['ok' => true, 'id' => (string) $transaction->id]);
    }

    /**
     * An agreement goes back to being a quotation (the client wants changes after all).
     * Nothing may have gone out yet, and no cover may have been sent to print.
     */
    public function reopen(Transaction $transaction)
    {
        return DB::transaction(function () use ($transaction) {
            $tx = Transaction::lockForUpdate()->findOrFail($transaction->id);
            if ($tx->items->sum('delivered_qty') > 0) {
                return response()->json(['message' => 'Part of this deal has already been delivered.'], 409);
            }
            // An invoice goes back one step, to the agreement.
            if ($tx->status === 'Invoiced') {
                $tx->status = 'Agreement';
                $tx->invoice_date = null;
                $tx->save();

                return response()->json(['ok' => true, 'id' => (string) $tx->id, 'status' => 'Agreement']);
            }
            if ($tx->status !== 'Agreement') {
                return response()->json(['message' => 'Only an agreement or an invoice can go back a step.'], 409);
            }
            if (PrintJob::where('transaction_id', $tx->id)->where('status', '!=', 'list')->exists()) {
                return response()->json(['message' => 'Covers for this deal have already been sent to print. Take them off the print list first.'], 409);
            }
            PrintJob::where('transaction_id', $tx->id)->get()->each->delete();
            $tx->status = 'Quotation';
            $tx->agreement_date = null;
            $tx->save();
            // The other versions closed when this one was agreed come back as quotations.
            $tx->versions()->where('id', '!=', $tx->id)->where('status', 'Cancelled')
                ->where('cancel_reason', 'Another version ('.$tx->ref_no.') was confirmed.')->get()
                ->each->update(['status' => 'Quotation', 'cancelled_by' => null, 'cancelled_at' => null, 'cancel_reason' => null]);

            return response()->json(['ok' => true, 'id' => (string) $tx->id]);
        });
    }

    private function saveMilestones(Transaction $tx, array $stages, int $start = 0): array
    {
        $out = [];
        foreach (array_values($stages) as $i => $m) {
            $out[] = $tx->milestones()->create([
                'position' => $start + $i,
                'label' => trim($m['label'] ?? '') ?: 'Stage '.($start + $i + 1),
                'amount' => round((float) $m['amount'], 2),
                'due_date' => $m['dueDate'] ?? null,
            ]);
        }

        return $out;
    }

    /**
     * The currency an offer is written in and its rate per $1. Dollars are always 1;
     * any other code must be in the currency list. A deal that already holds money
     * keeps its currency, since those payments were taken in it.
     */
    private function currency(array $data, ?Transaction $locked = null): array
    {
        $code = strtoupper($data['currency'] ?? 'USD');
        if ($locked && $code !== ($locked->currency ?: 'USD')) {
            throw ValidationException::withMessages(['currency' => 'This deal already has payments in '.($locked->currency ?: 'USD').', so it stays in that currency.']);
        }
        if ($code === 'USD') {
            return ['USD', 1];
        }
        $currency = Currency::where('code', $code)->first();
        if (! $currency || (! $currency->active && $code !== $locked?->currency)) {
            throw ValidationException::withMessages(['currency' => $code.' is not in the currency list.']);
        }

        return [$code, round((float) ($data['fxRate'] ?? $currency->rate), 6)];
    }

    private function offerRules(): array
    {
        return [
            'milestones' => 'nullable|array|max:20',
            'milestones.*.label' => 'nullable|string|max:120',
            'milestones.*.amount' => 'required|numeric|gt:0',
            'milestones.*.dueDate' => 'nullable|date',
            'clientId' => 'required|integer|exists:clients,id',
            'region' => 'required|in:West Bank,48 Region',
            'dealType' => 'required|in:Direct,Partner',
            'serviceType' => 'required|in:With Programming,Without Programming',
            'date' => 'required|date',
            'dueDate' => 'nullable|date',
            'notes' => 'nullable|string|max:5000',
            'site' => 'nullable|string|max:255',
            'tableTitle' => 'nullable|string|max:255',
            'salutation' => 'nullable|in:Mr.,Mrs.,Ms.,none',
            'engineer' => 'nullable|string|max:120',
            'soldBy' => 'nullable|string|max:120',
            'warrantyMonths' => 'nullable|integer|min:0|max:240',
            'lines' => 'required|array|min:1',
            'lines.*.kind' => 'required|in:product,combo,service',
            'lines.*.serviceId' => 'nullable|integer',
            'lines.*.name' => 'nullable|string|max:255',
            'lines.*.unit' => 'nullable|string|max:40',
            'lines.*.productId' => 'nullable|integer',
            'lines.*.baseId' => 'nullable|integer',
            'lines.*.base2Id' => 'nullable|integer',
            'lines.*.coverId' => 'nullable|integer',
            'lines.*.coverType' => 'nullable|string|max:20',
            // A row at 0 prints as an option the client could add; at least one row needs a quantity.
            'lines.*.qty' => 'required|integer|min:0',
            'setId' => 'nullable|integer|exists:offer_sets,id',
            'currency' => 'nullable|string|size:3',
            'discountPct' => 'nullable|numeric|min:0|max:0.95',
            'fxRate' => 'nullable|numeric|gt:0',
            'lines.*.unitPrice' => 'required|numeric|min:0',
            'lines.*.standardPrice' => 'nullable|numeric|min:0',
        ];
    }

    /** Line items with names and cost taken from the stock records, never from the browser. */
    private function buildItems(array $lines): array
    {
        $items = [];
        foreach ($lines as $i => $line) {
            if ($line['kind'] === 'service') {
                // A listed service, or one typed in for this offer only.
                $service = ! empty($line['serviceId']) ? Service::find($line['serviceId']) : null;
                $name = trim($line['name'] ?? '') ?: $service?->name;
                if (! $name) {
                    throw ValidationException::withMessages(["lines.$i" => 'Say what the work is on every service line.']);
                }
                $items[] = [
                    'kind' => 'service', 'service_id' => $service?->id, 'product_id' => null, 'base_id' => null, 'base2_id' => null, 'cover_id' => null,
                    'name' => $name, 'unit' => ($line['unit'] ?? null) ?: $service?->unit, 'cost_snapshot' => 0,
                    'qty' => (int) $line['qty'],
                    'unit_price' => round((float) $line['unitPrice'], 2),
                    'standard_price' => round((float) ($line['standardPrice'] ?? 0), 2),
                ];

                continue;
            }
            if ($line['kind'] === 'combo') {
                // A base is sold with a cover type (Q, S…); the colour may already be known or chosen later.
                $base = Base::find($line['baseId'] ?? 0);
                // A second base can join the first under the same cover (one line, both taken from stock).
                $base2 = ! empty($line['base2Id']) ? Base::find($line['base2Id']) : null;
                if (! empty($line['base2Id']) && ! $base2) {
                    throw ValidationException::withMessages(["lines.$i" => 'The second base is not in the list.']);
                }
                $cover = ! empty($line['coverId']) ? Cover::find($line['coverId']) : null;
                $type = ($line['coverType'] ?? null) ?: $cover?->line;
                if (! $base || (! $cover && ! $type)) {
                    throw ValidationException::withMessages(["lines.$i" => 'Choose a base and its cover type for every line.']);
                }
                if ($cover && $type && $cover->line && $cover->line !== $type) {
                    throw ValidationException::withMessages(["lines.$i" => $cover->name.' is not a '.$type.' cover.']);
                }
                if ($cover && ! $cover->fits($base)) {
                    throw ValidationException::withMessages(["lines.$i" => $cover->name.' ('.$cover->size.') does not fit '.$base->name.'.']);
                }
                if (! $cover && ! CoverType::where('code', $type)->exists()) {
                    throw ValidationException::withMessages(["lines.$i" => 'Cover type '.$type.' is not in the list.']);
                }
                $row = [
                    'kind' => 'combo', 'base_id' => $base->id, 'base2_id' => $base2?->id, 'cover_id' => $cover?->id, 'cover_type' => $type, 'product_id' => null,
                    // The client sees the base's name ("first + second" for two); the colour is the warehouse's business.
                    'name' => $base2 ? self::pairName($base->name, $base2->name) : $base->name,
                    // Until the colour is chosen, the cover's cost is the average of that type's covers.
                    'cost_snapshot' => (float) $base->cost + (float) ($base2?->cost ?? 0) + (float) ($cover ? $cover->cost : (Cover::where('line', $type)->avg('cost') ?? 0)),
                ];
            } else {
                $product = Product::find($line['productId'] ?? 0);
                if (! $product) {
                    throw ValidationException::withMessages(["lines.$i" => 'Choose an item for every line.']);
                }
                $row = [
                    'kind' => 'product', 'product_id' => $product->id, 'base_id' => null, 'base2_id' => null, 'cover_id' => null,
                    'name' => $product->name, 'cost_snapshot' => (float) $product->cost,
                ];
            }
            $items[] = $row + [
                'qty' => (int) $line['qty'],
                'unit_price' => round((float) $line['unitPrice'], 2),
                'standard_price' => round((float) ($line['standardPrice'] ?? 0), 2),
            ];
        }

        return $items;
    }

    /** "1 gang lighting +" and "3 gang curtain +" read "1 gang lighting + 3 gang curtain". */
    public static function pairName(string $a, string $b): string
    {
        $trim = fn ($n) => rtrim(trim($n), " +");

        return $trim($a).' + '.$trim($b);
    }

    private function requireQuantity(array $items): void
    {
        if (! array_filter($items, fn ($i) => $i['qty'] > 0)) {
            throw ValidationException::withMessages(['lines' => 'Give at least one row a quantity.']);
        }
    }

    /** What the lines come to after the discount on the total (labour is not discounted). */
    private function itemsSubtotal(array $items, float $discount = 0): float
    {
        $all = array_sum(array_map(fn ($i) => $i['qty'] * $i['unit_price'], $items));
        $goods = array_sum(array_map(fn ($i) => $i['kind'] === 'service' ? 0 : $i['qty'] * $i['unit_price'], $items));

        return $all - $goods * $discount;
    }

    private function codes(array $data): array
    {
        return [$data['region'] === '48 Region' ? 'L' : 'W', $data['dealType'] === 'Partner' ? 'P' : 'D'];
    }

    private function ref(string $yymm, string $rc, string $tc, int $seq): string
    {
        return $yymm.$rc.$tc.str_pad((string) $seq, 2, '0', STR_PAD_LEFT);
    }
}
