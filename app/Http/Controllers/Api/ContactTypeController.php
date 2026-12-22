<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\CompanySetting;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** The company's own contact types, besides End User, Dealer and Partner. */
class ContactTypeController extends Controller
{
    public function save(Request $request)
    {
        $data = $request->validate([
            'types' => 'present|array|max:30',
            'types.*.name' => 'required|string|max:40',
            'types.*.basis' => 'required|in:Dealer,End user',
            'types.*.was' => 'nullable|string|max:40',
        ]);
        $fixed = array_column(CompanySetting::BASE_TYPES, 'name');
        $seen = array_map('mb_strtolower', $fixed);
        $out = [];
        foreach ($data['types'] as $i => $t) {
            $name = trim($t['name']);
            if (in_array(mb_strtolower($name), $seen, true)) {
                throw ValidationException::withMessages(["types.$i.name" => 'There is already a type called '.$name.'.']);
            }
            $seen[] = mb_strtolower($name);
            $out[] = ['name' => $name, 'basis' => $t['basis'], 'was' => $t['was'] ?? null];
        }
        $old = array_column(array_filter(CompanySetting::contactTypes(), fn ($t) => ! $t['fixed']), 'name');
        $kept = array_filter(array_column($out, 'was'));
        foreach (array_diff($old, $kept) as $gone) {
            if (Client::where('type', $gone)->exists()) {
                throw ValidationException::withMessages(['types' => 'Some contacts are '.$gone.'. Give them another type first, or keep it.']);
            }
        }
        // A renamed type takes its contacts along.
        foreach ($out as $t) {
            if ($t['was'] && $t['was'] !== $t['name']) {
                Client::where('type', $t['was'])->get()->each->update(['type' => $t['name']]);
            }
        }
        CompanySetting::current()->update(['contact_types' => json_encode(array_map(fn ($t) => ['name' => $t['name'], 'basis' => $t['basis']], $out))]);

        return response()->json(['ok' => true, 'types' => CompanySetting::contactTypes()]);
    }
}
