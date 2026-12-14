<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PrintJob extends Model
{
    use Concerns;

    /** Still going: not yet with the client, not wasted. */
    /** list → to_print (sent: blank covers off the shelf) → printed → delivered; or wasted by a reprint. */
    public const ACTIVE = ['list', 'to_print', 'printed'];

    protected $guarded = [];

    public function line(): BelongsTo
    {
        return $this->belongsTo(TransactionItem::class, 'transaction_item_id');
    }

    public function toApi(): array
    {
        return [
            'id' => self::sid($this->id),
            'transactionId' => self::sid($this->transaction_id),
            'lineId' => self::sid($this->transaction_item_id),
            'coverId' => self::sid($this->cover_id),
            'readyCoverId' => self::sid($this->ready_cover_id),
            'qty' => (int) $this->qty,
            'itemName' => (string) $this->item_name,
            'room' => (string) $this->room,
            'note' => (string) $this->note,
            'status' => $this->status,
            'reprintOf' => self::sid($this->reprint_of),
            'reprintReason' => (string) $this->reprint_reason,
            'sentOn' => self::d($this->sent_on),
            'printedOn' => self::d($this->printed_on),
            'deliveredOn' => self::d($this->delivered_on),
        ];
    }
}
