<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Project extends Model
{
    use Concerns;

    public const TYPES = ['Apartment', 'Villa', 'Building', 'Office', 'Shop'];

    /** The project's own stages, after its offer is delivered. */
    public const WORK_STAGES = ['Installation', 'Programming', 'Support', 'Handover'];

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
            'workStage' => $this->work_stage,
            'workStageDate' => self::d($this->work_stage_date),
            'createdBy' => $this->created_by ? (string) $this->created_by : null,
            'createdAt' => optional($this->created_at)->toIso8601String(),
        ];
    }
}
