<?php

namespace App\Http\Middleware;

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

        return $next($request);
    }
}
