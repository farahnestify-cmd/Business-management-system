<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Payment extends Model
{
    use Concerns;

    protected $guarded = [];

    public const CHEQUE_STATES = ['received', 'deposited', 'cleared', 'bounced'];

    /** A payment can settle the last of a project: see Project::syncHandover. */
    protected static function booted(): void
    {
        static::saved(function (Payment $p) {
            if ($p->transaction_id) {
                Project::syncHandover(Transaction::whereKey($p->transaction_id)->value('project_id'));
            }
        });
    }

    /** A bounced cheque is not money received. */
    public function counts(): bool
    {
        return $this->cheque_status !== 'bounced';
    }

    /** The cheque fields sent with a payment, ready to save (a new cheque starts as received). */
    public static function chequeFields(array $data): array
    {
        if (($data['method'] ?? null) !== 'Cheque') {
            return [];
        }

        return [
            'cheque_no' => $data['chequeNo'] ?? null,
            'cheque_bank' => $data['chequeBank'] ?? null,
            'cheque_due' => $data['chequeDue'] ?? null,
            'cheque_status' => 'received',
            'cheque_status_date' => now()->toDateString(),
        ];
    }

    public const CHEQUE_RULES = [
        'chequeNo' => 'nullable|string|max:60',
        'chequeBank' => 'nullable|string|max:120',
        'chequeDue' => 'nullable|date',
    ];

    public function toApi(): array
    {
        return [
            'id' => self::sid($this->id),
            'date' => self::d($this->date),
            'amount' => (float) $this->amount,
            'method' => $this->method,
            'type' => $this->type,
            'note' => (string) $this->note,
            'chequeNo' => (string) $this->cheque_no,
            'chequeBank' => (string) $this->cheque_bank,
            'chequeDue' => self::d($this->cheque_due),
            'chequeStatus' => $this->cheque_status,
            'chequeStatusDate' => self::d($this->cheque_status_date),
        ];
    }
}
