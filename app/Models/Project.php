<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Project extends Model
{
    use Concerns;

    public const TYPES = ['Apartment', 'Villa', 'Building', 'Office', 'Shop'];

    protected $guarded = [];

    public function offers(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    public function toApi(): array
    {
        return [
            'id' => self::sid($this->id),
            'name' => $this->name,
            'region' => $this->region,
            'city' => (string) $this->city,
            'type' => $this->type,
            'clientId' => self::sid($this->client_id),
            'notes' => (string) $this->notes,
            'createdAt' => optional($this->created_at)->toIso8601String(),
        ];
    }
}
