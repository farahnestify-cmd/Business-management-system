<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Delivery;
use App\Models\ServiceRequest;
use App\Support\RecycleBin;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** A client calls with a problem: what it is, on which delivered item, and how it ended. */
class ServiceRequestController extends Controller
{
    private function rules(): array
    {
        return [
            'clientId' => 'required|integer|exists:clients,id',
            'transactionId' => 'nullable|integer|exists:transactions,id',
            'deliveryId' => 'nullable|integer|exists:deliveries,id',
            'itemName' => 'nullable|string|max:255',
            'issue' => 'required|string|max:5000',
            'status' => 'required|in:'.implode(',', ServiceRequest::STATES),
            'inWarranty' => 'nullable|boolean',
            'technician' => 'nullable|string|max:120',
            'resolution' => 'nullable|string|max:5000',
            'openedOn' => 'nullable|date',
        ];
    }

    private function fill(ServiceRequest $sr, array $data): void
    {
        // The delivered item names the deal; the browser's word is not needed for it.
        $delivery = ! empty($data['deliveryId']) ? Delivery::with('line')->find($data['deliveryId']) : null;
        $sr->fill([
            'client_id' => $data['clientId'],
            'delivery_id' => $delivery?->id,
            'transaction_id' => $delivery?->transaction_id ?? ($data['transactionId'] ?? null),
            'item_name' => ($data['itemName'] ?? null) ?: $delivery?->line?->name,
            'issue' => $data['issue'],
            'in_warranty' => $data['inWarranty'] ?? null,
            'technician' => $data['technician'] ?? null,
            'resolution' => $data['resolution'] ?? null,
            'opened_on' => $data['openedOn'] ?? ($sr->opened_on ?: now()->toDateString()),
        ]);
        // Closing a request dates it; opening it again clears the date.
        if ($data['status'] !== $sr->status) {
            $sr->closed_on = $data['status'] === 'done' ? now()->toDateString() : null;
        }
        $sr->status = $data['status'];
    }

    public function store(Request $request)
    {
        $data = $request->validate($this->rules());
        $sr = new ServiceRequest(['created_by' => $request->user()->id]);
        $this->fill($sr, $data);
        $sr->save();

        return response()->json(['id' => (string) $sr->id], 201);
    }

    public function update(Request $request, ServiceRequest $serviceRequest)
    {
        $this->fill($serviceRequest, $request->validate($this->rules()));
        $serviceRequest->save();

        return response()->json(['id' => (string) $serviceRequest->id]);
    }

    public function destroy(ServiceRequest $serviceRequest)
    {
        DB::transaction(fn () => RecycleBin::trash('service_request', $serviceRequest, $serviceRequest->item_name ?: 'Service request'));

        return response()->json(['ok' => true, 'undo' => RecycleBin::$lastUndo]);
    }
}
