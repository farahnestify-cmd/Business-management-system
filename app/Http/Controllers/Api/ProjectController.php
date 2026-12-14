<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\Transaction;
use App\Support\RecycleBin;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Projects: the place being fitted (an apartment, a villa, a shop...). A project
 * is linked to its price offers; its number is its offer's number, and its stage
 * is where that offer has got to (both worked out in the browser).
 */
class ProjectController extends Controller
{
    private function rules(bool $creating): array
    {
        $s = $creating ? '' : 'sometimes|';

        return [
            'name' => $s.'required|string|max:255',
            'region' => $s.'required|in:West Bank,48 Region',
            'city' => 'nullable|string|max:120',
            'type' => $s.'required|in:'.implode(',', Project::TYPES),
            'clientId' => 'nullable|integer|exists:clients,id',
            'notes' => 'nullable|string|max:5000',
            'workStage' => 'nullable|in:'.implode(',', Project::WORK_STAGES),
        ];
    }

    private function fill(Project $project, array $data): void
    {
        foreach (['name' => 'name', 'region' => 'region', 'city' => 'city', 'type' => 'type', 'clientId' => 'client_id', 'notes' => 'notes'] as $key => $col) {
            if (array_key_exists($key, $data)) {
                $project->{$col} = $data[$key];
            }
        }
    }

    /** A new project; with offerId it is made from that offer and linked to it straight away. */
    public function store(Request $request)
    {
        $data = $request->validate($this->rules(true) + ['offerId' => 'nullable|integer|exists:transactions,id']);
        $project = DB::transaction(function () use ($data, $request) {
            $project = new Project;
            $this->fill($project, $data);
            $project->created_by = $request->user()->id;
            $project->save();
            if (! empty($data['offerId'])) {
                $this->link(Transaction::findOrFail($data['offerId']), $project->id);
            }

            return $project;
        });

        return response()->json(['id' => (string) $project->id], 201);
    }

    public function update(Request $request, Project $project)
    {
        $data = $request->validate($this->rules(false));
        $this->fill($project, $data);
        if (array_key_exists('workStage', $data) && $data['workStage'] !== $project->work_stage) {
            // Installation and what follows come once the offer has been delivered.
            if ($data['workStage'] && ! $project->offers()->where('status', 'Delivered')->exists()) {
                throw ValidationException::withMessages(['workStage' => 'The project moves to '.$data['workStage'].' once its offer is delivered.']);
            }
            $project->work_stage = $data['workStage'];
            $project->work_stage_date = $data['workStage'] ? now()->toDateString() : null;
        }
        $project->save();

        return response()->json(['id' => (string) $project->id]);
    }

    public function destroy(Project $project)
    {
        DB::transaction(fn () => RecycleBin::trash('project', $project, $project->name));

        return response()->json(['ok' => true, 'undo' => RecycleBin::$lastUndo]);
    }

    /** Link an offer (every version of it) to a project, or unlink it with projectId null. */
    public function linkOffer(Request $request, Transaction $transaction)
    {
        $data = $request->validate(['projectId' => 'nullable|integer|exists:projects,id']);
        DB::transaction(fn () => $this->link($transaction, $data['projectId'] ?? null));

        return response()->json(['ok' => true]);
    }

    private function link(Transaction $offer, ?int $projectId): void
    {
        $offer->versions()->get()->each->update(['project_id' => $projectId]);
        if ($offer->project_id !== $projectId) {
            $offer->update(['project_id' => $projectId]);
        }
    }
}
