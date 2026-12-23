<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ClientAdvance;
use App\Models\Payment;
use App\Models\Transaction;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * A payment taken before its deal is in the system: kept on the client, and moved onto the
 * offer, agreement or sales order (as an ordinary payment) once that deal exists.
 */
class AdvanceController extends Controller
{
    public function store(Request $request)
    {
        $data = $request->validate([
            'clientId' => 'required|integer|exists:clients,id',
            'amount' => 'required|numeric|gt:0',
            'date' => 'nullable|date',
            'method' => 'required|in:Cash,Bank Transfer,Cheque',
            'purpose' => 'nullable|in:'.implode(',', ClientAdvance::PURPOSES),
            'note' => 'nullable|string|max:500',
        ] + Payment::CHEQUE_RULES);
        $cheque = $data['method'] === 'Cheque';
        $advance = ClientAdvance::create([
            'client_id' => $data['clientId'], 'amount' => round((float) $data['amount'], 2),
            'date' => $data['date'] ?? now()->toDateString(), 'method' => $data['method'],
            'purpose' => $data['purpose'] ?? null, 'note' => $data['note'] ?? null,
            'cheque_no' => $cheque ? ($data['chequeNo'] ?? null) : null,
            'cheque_bank' => $cheque ? ($data['chequeBank'] ?? null) : null,
            'cheque_due' => $cheque ? ($data['chequeDue'] ?? null) : null,
            'cheque_status' => $cheque ? 'received' : null,
            'created_by' => auth()->id(),
        ]);

        return response()->json(['ok' => true, 'id' => (string) $advance->id], 201);
    }

    public function destroy(ClientAdvance $advance)
    {
        if ($advance->transaction_id) {
            return response()->json(['message' => 'This payment is already on a deal. Delete it there.'], 409);
        }
        $advance->delete();

        return response()->json(['ok' => true]);
    }

    /** A cheque kept on the client's account: its details, and in hand or deposited. */
    public function cheque(Request $request, ClientAdvance $advance)
    {
        $data = $request->validate(\App\Models\Payment::CHEQUE_RULES + ['status' => 'nullable|in:received,deposited']);
        if ($advance->method !== 'Cheque') {
            return response()->json(['message' => 'This payment was not made by cheque.'], 409);
        }
        $advance->update(array_filter([
            'cheque_no' => $data['chequeNo'] ?? $advance->cheque_no,
            'cheque_bank' => $data['chequeBank'] ?? $advance->cheque_bank,
            'cheque_due' => $data['chequeDue'] ?? $advance->cheque_due,
            'cheque_status' => $data['status'] ?? $advance->cheque_status ?? 'received',
        ], fn ($v) => $v !== null));

        return response()->json(['ok' => true]);
    }

    public function apply(Request $request, ClientAdvance $advance)
    {
        $data = $request->validate(['transactionId' => 'required|integer|exists:transactions,id']);
        DB::transaction(fn () => self::applyTo(ClientAdvance::lockForUpdate()->findOrFail($advance->id), Transaction::lockForUpdate()->findOrFail($data['transactionId'])));

        return response()->json(['ok' => true]);
    }

    /** Moves an advance onto a deal as a payment (same date, method and cheque details). */
    public static function applyTo(ClientAdvance $advance, Transaction $tx): Payment
    {
        if ($advance->transaction_id) {
            throw ValidationException::withMessages(['advance' => 'This payment is already on a deal.']);
        }
        if ((int) $advance->client_id !== (int) $tx->client_id) {
            throw ValidationException::withMessages(['advance' => 'That payment was made by another client.']);
        }
        if ($tx->status === 'Cancelled') {
            throw ValidationException::withMessages(['advance' => 'This deal is cancelled.']);
        }
        $balance = $tx->total() - $tx->paid();
        if ((float) $advance->amount > $balance + 0.005) {
            throw ValidationException::withMessages(['advance' => 'The $'.number_format((float) $advance->amount, 2).' paid in advance is more than the $'.number_format(max(0, $balance), 2).' still owed on '.$tx->ref_no.'.']);
        }
        $payment = $tx->payments()->create([
            'date' => $advance->date, 'amount' => $advance->amount, 'method' => $advance->method,
            'type' => $tx->payments()->exists() ? 'Advance payment' : 'Down Payment',
            'note' => trim('Paid in advance'.($advance->purpose ? ' for the '.strtolower($advance->purpose) : '').($advance->note ? '. '.$advance->note : '')),
        ] + ($advance->method === 'Cheque' ? [
            'cheque_no' => $advance->cheque_no, 'cheque_bank' => $advance->cheque_bank, 'cheque_due' => $advance->cheque_due, 'cheque_status' => $advance->cheque_status ?: 'received',
        ] : []));
        $advance->update(['transaction_id' => $tx->id, 'payment_id' => $payment->id, 'applied_on' => now()->toDateString()]);

        return $payment;
    }
}
