<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Money a client paid before the deal it is for was written: kept on the client until applied. */
class ClientAdvance extends Model
{
    use Concerns;

    protected $guarded = [];

    protected $casts = ['date' => 'date', 'cheque_due' => 'date', 'applied_on' => 'date'];

    public const PURPOSES = ['Price offer', 'Agreement', 'Sales order'];

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    public function toApi(): array
    {
        return [
            'id' => self::sid($this->id),
            'clientId' => self::sid($this->client_id),
            'date' => self::d($this->date),
            'amount' => (float) $this->amount,
            'method' => $this->method,
            'purpose' => (string) $this->purpose,
            'note' => (string) $this->note,
            'chequeNo' => (string) $this->cheque_no,
            'chequeBank' => (string) $this->cheque_bank,
            'chequeDue' => self::d($this->cheque_due),
            'chequeStatus' => $this->method === 'Cheque' ? ($this->cheque_status ?: 'received') : null,
            'transactionId' => self::sid($this->transaction_id),
            'appliedOn' => self::d($this->applied_on),
        ];
    }
}
