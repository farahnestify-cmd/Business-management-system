<?php

namespace App\Http\Middleware;

use App\Models\Client;
use App\Models\Project;
use App\Models\Transaction;
use App\Support\Permissions;
use Closure;
use Illuminate\Http\Request;

/** perm:area,level — the account needs at least that level in that area. */
class RequirePermission
{
    public function handle(Request $request, Closure $next, string $area, string $level = '2')
    {
        $user = $request->user();
        if (! $user || ! $user->hasAccess($area, (int) $level)) {
            $what = Permissions::AREAS[$area][0] ?? $area;

            return response()->json(['message' => 'Your account cannot '.((int) $level >= 2 ? 'change' : 'see').' '.strtolower($what).'. Ask the owner for access.'], 403);
        }

        // Kept to its own offers: only the offers it wrote (any version of them).
        if ($user->ownOnly('sales')) {
            foreach ($request->route()?->parameters() ?? [] as $param) {
                if ($param instanceof Transaction && ! $param->ownedBy((int) $user->id)) {
                    return response()->json(['message' => 'Your account works only with the offers it wrote.'], 403);
                }
            }
        }
        // Kept to its own contacts: offers only for the clients it added.
        if ($user->ownOnly('contacts') && $request->filled('clientId')
            && (int) (Client::whereKey($request->input('clientId'))->value('created_by') ?? 0) !== (int) $user->id) {
            return response()->json(['message' => 'Your account works only with the contacts it added.'], 403);
        }

        // An account kept to its own projects works only with the projects it made.
        // (An offer written for a project counts too: it names projectId.)
        if ($user->ownOnly('projects')) {
            $ids = [];
            foreach ($request->route()?->parameters() ?? [] as $param) {
                if ($param instanceof Project) {
                    $ids[] = $param->created_by;
                }
                if ($area === 'projects' && $param instanceof Transaction && $param->project_id) {   // taking an offer off a project
                    $ids[] = Project::whereKey($param->project_id)->value('created_by') ?? 0;
                }
            }
            if ($request->filled('projectId')) {
                $ids[] = Project::whereKey($request->input('projectId'))->value('created_by') ?? 0;
            }
            if ($area === 'projects' && $request->filled('offerId') && ($pid = Transaction::whereKey($request->input('offerId'))->value('project_id'))) {
                $ids[] = Project::whereKey($pid)->value('created_by') ?? 0;
            }
            foreach ($ids as $by) {
                if ((int) $by !== (int) $user->id) {
                    return response()->json(['message' => 'Your account works only with the projects it made.'], 403);
                }
            }
        }

        // An account kept to one region works only with that region's offers and projects.
        if ($only = $user->regionFor($area)) {
            $regions = [];
            foreach ($request->route()?->parameters() ?? [] as $param) {
                if (($area === 'sales' && $param instanceof Transaction) || ($area === 'projects' && $param instanceof Project)) {
                    $regions[] = $param->region;
                }
            }
            if ($area === 'projects' && $request->filled('projectId')) {
                $regions[] = Project::whereKey($request->input('projectId'))->value('region');
            }
            if ($request->has('region')) {
                $regions[] = $request->input('region');
            }
            foreach ($regions as $r) {
                if ($r !== null && $r !== $only) {
                    return response()->json(['message' => 'Your account works only with '.($only === '48 Region' ? '48' : $only).' '.($area === 'sales' ? 'offers' : 'projects').'.'], 403);
                }
            }
        }

        return $next($request);
    }
}
