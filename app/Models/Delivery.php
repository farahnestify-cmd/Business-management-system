<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Delivery extends Model
{
    use Concerns;

    protected $guarded = [];

    public function line(): BelongsTo
    {
        return $this->belongsTo(TransactionItem::class, 'transaction_item_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Flattened with the line's item ids so the browser can filter by product, base or cover. */
    public function toApi(): array
    {
        $li = $this->line;

        return [
            'id' => self::sid($this->id),
            'transactionId' => self::sid($this->transaction_id),
            'lineId' => self::sid($this->transaction_item_id),
            'name' => (string) $li?->name,
            'kind' => $li?->kind,
            'productId' => self::sid($li?->product_id),
            'baseId' => self::sid($li?->base_id),
            'base2Id' => self::sid($li?->base2_id),
            'coverId' => self::sid($li?->cover_id),
            'qty' => (int) $this->qty,
            // Covers that left with the bases (deliveries made before covers went through printing).
            'coverQty' => $this->cover_qty === null ? null : (int) $this->cover_qty,
            'type' => $this->type ?: 'out',
            'note' => (string) $this->note,
            'date' => self::d($this->delivered_on),
            'by' => (string) $this->user?->name,
        ];
    }
}
