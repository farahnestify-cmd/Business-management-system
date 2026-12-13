<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ServiceRequest extends Model
{
    use Concerns;

    public const STATES = ['open', 'in_progress', 'done'];

    protected $guarded = [];

    protected $casts = ['in_warranty' => 'boolean'];

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function toApi(): array
    {
        return [
            'id' => self::sid($this->id),
            'clientId' => self::sid($this->client_id),
            'transactionId' => self::sid($this->transaction_id),
            'deliveryId' => self::sid($this->delivery_id),
            'itemName' => (string) $this->item_name,
            'issue' => (string) $this->issue,
            'status' => $this->status,
            'inWarranty' => $this->in_warranty,
            'technician' => (string) $this->technician,
            'resolution' => (string) $this->resolution,
            'openedOn' => self::d($this->opened_on),
            'closedOn' => self::d($this->closed_on),
            'createdByName' => (string) $this->creator?->name,
        ];
    }
}
