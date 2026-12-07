<?php

namespace App\Http\Middleware;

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
