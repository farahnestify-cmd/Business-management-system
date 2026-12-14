<?php

namespace App\Support;

use App\Models\User;

/**
 * What each account may see and change, area by area:
 * 0 = hidden, 1 = can see, 2 = can see and change.
 *
 * The owner always has everything (and alone manages accounts, backups and the
 * bin). Admin and Sales are starting points: each account can be adjusted.
 */
class Permissions
{
    /** area => [label, the levels it offers] */
    public const AREAS = [
        'sales' => ['Offers and deals', [0, 1, 2]],
        'projects' => ['Projects', [0, 1, 2]],
        'contacts' => ['Contacts', [0, 1, 2]],
        'service' => ['Warranty and service requests', [0, 1, 2]],
        'inventory' => ['Stock and catalogue', [0, 1, 2]],
        'purchasing' => ['Purchase orders and suppliers', [0, 1, 2]],
        'money' => ['Money (expenses, payments, profit)', [0, 1, 2]],
        'reports' => ['Monthly reports', [0, 1]],
        'team' => ['Team and salaries', [0, 1, 2]],
        'settings' => ['Company settings, currencies, price tiers', [0, 2]],
        'costs' => ['Cost prices and margins', [0, 1]],
    ];

    /** Areas that can be kept to one region, and the regions there are. */
    public const REGIONAL = ['sales', 'projects', 'contacts'];

    public const REGIONS = ['West Bank', '48 Region'];

    /** Areas where an account can be kept to the records it made itself. */
    public const OWNABLE = ['sales', 'projects', 'contacts'];

    public const PRESETS = [
        'admin' => ['sales' => 2, 'projects' => 2, 'contacts' => 2, 'service' => 2, 'inventory' => 2, 'purchasing' => 0, 'money' => 0,
            'reports' => 0, 'team' => 0, 'settings' => 2, 'costs' => 0],
        'staff' => ['sales' => 2, 'projects' => 2, 'contacts' => 2, 'service' => 2, 'inventory' => 1, 'purchasing' => 0, 'money' => 0,
            'reports' => 0, 'team' => 0, 'settings' => 0, 'costs' => 0],
    ];

    /** The account's levels, every area filled in. */
    public static function for(User $user): array
    {
        if ($user->role === 'owner') {
            return array_map(fn ($a) => max($a[1]), self::AREAS);
        }
        $out = self::PRESETS[$user->role] ?? self::PRESETS['staff'];
        $own = is_array($user->permissions) ? $user->permissions : [];
        foreach (self::AREAS as $area => [, $levels]) {
            if (array_key_exists($area, $own)) {
                $out[$area] = self::clamp((int) $own[$area], $levels);
            }
        }

        return $out;
    }

    /** area => the one region this account is kept to there (only areas that are kept to one). */
    public static function regions(User $user): array
    {
        if ($user->role === 'owner' || ! is_array($user->permissions)) {
            return [];
        }

        return array_filter((array) ($user->permissions['regions'] ?? []),
            fn ($r, $a) => in_array($a, self::REGIONAL, true) && in_array($r, self::REGIONS, true), ARRAY_FILTER_USE_BOTH);
    }

    /** The areas where this account sees only what it made itself. */
    public static function own(User $user): array
    {
        if ($user->role === 'owner' || ! is_array($user->permissions)) {
            return [];
        }

        return array_values(array_intersect(self::OWNABLE, (array) ($user->permissions['own'] ?? [])));
    }

    /** Keep only known areas, each at a level that area offers, and known region limits. */
    public static function clean(?array $perms): ?array
    {
        if ($perms === null) {
            return null;
        }
        $out = [];
        foreach (self::AREAS as $area => [, $levels]) {
            if (array_key_exists($area, $perms)) {
                $out[$area] = self::clamp((int) $perms[$area], $levels);
            }
        }
        $regions = [];
        foreach ((array) ($perms['regions'] ?? []) as $area => $region) {
            if (in_array($area, self::REGIONAL, true) && in_array($region, self::REGIONS, true)) {
                $regions[$area] = $region;
            }
        }
        if ($regions) {
            $out['regions'] = $regions;
        }
        $own = array_values(array_intersect(self::OWNABLE, (array) ($perms['own'] ?? [])));
        if ($own) {
            $out['own'] = $own;
        }

        return $out;
    }

    private static function clamp(int $level, array $levels): int
    {
        // A level the area does not offer falls to the nearest one below it.
        $ok = array_filter($levels, fn ($l) => $l <= $level);

        return $ok ? max($ok) : 0;
    }
}
