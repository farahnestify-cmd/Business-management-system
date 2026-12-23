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

    /**
     * Everything delivered and everything paid: the project is handed over.
     * Counts the latest version of each of its offers, leaving cancelled ones out.
     * Only moves forward: a project already at Handover stays there.
     */
    public static function syncHandover($projectId): void
    {
        if (! $projectId || ! ($project = static::find($projectId)) || $project->work_stage === 'Handover') {
            return;
        }
        $offers = $project->offers()->with(['items', 'payments'])->get()
            ->groupBy(fn ($t) => $t->root_ref ?: $t->ref_no)
            ->map(fn ($versions) => $versions->sortByDesc(fn ($t) => (int) ($t->version ?: 1))->first())
            ->reject(fn ($t) => $t->status === 'Cancelled');
        if ($offers->isEmpty()) {
            return;
        }
        $done = $offers->every(fn ($t) => $t->status === 'Delivered' && $t->total() - $t->paid() <= 0.01);
        if ($done) {
            $project->forceFill(['work_stage' => 'Handover', 'work_stage_date' => now()->toDateString()])->save();
        }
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
