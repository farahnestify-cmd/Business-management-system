<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Client extends Model
{
    use Concerns;

    protected $guarded = [];

    public function toApi(): array
    {
        return [
            'id' => self::sid($this->id),
            'name' => $this->name,
            'salutation' => (string) $this->salutation,
            'type' => $this->type,
            'tierId' => self::sid($this->tier_id),
            'region' => $this->region,
            'discountPct' => (float) $this->discount_pct,
            'phone' => (string) $this->phone,
            'email' => (string) $this->email,
            'notes' => (string) $this->notes,
            'createdBy' => $this->created_by ? (string) $this->created_by : null,
        ];
    }
}
