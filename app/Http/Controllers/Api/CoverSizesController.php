<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Cover;
use App\Support\BigValues;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * One colour, one form: a cover colour is kept as one stock record per size (120, 147),
 * each counted on its own, and saved together with a quantity for each size.
 */
class CoverSizesController extends Controller
{
    public const SIZES = ['120', '147'];

    /** The records of one colour: same name, type and printed design. */
    public static function siblings(Cover $cover)
    {
        return Cover::where('name', $cover->name)->where('line', $cover->line)
            ->where(fn ($q) => $cover->design ? $q->where('design', $cover->design) : $q->whereNull('design')->orWhere('design', ''))
            ->orderBy('id')->get();
    }

    public function save(Request $request)
    {
        $data = $request->validate([
            'id' => 'nullable|integer|exists:covers,id',
            'name' => 'required|string|max:255',
            'line' => 'required|string|max:40',
            'color' => 'nullable|string|max:60',
            'finish' => 'required|in:Glossy,Matte',
            'design' => 'nullable|string|max:160',
            'cost' => 'nullable|numeric|min:0',
            'reorderThreshold' => 'nullable|integer|min:0',
            'imageData' => 'nullable|string|max:3000000',
            'stock' => 'required|array',
            'stock.*' => 'nullable|integer|min:0',
        ]);
        $stock = array_intersect_key($data['stock'], array_flip(self::SIZES));
        if (! array_filter($stock, fn ($q) => $q !== null)) {
            return response()->json(['message' => 'Enter how many there are of at least one size.'], 422);
        }
        $seesCosts = $request->user()->seesCosts();

        $ids = DB::transaction(function () use ($data, $stock, $request, $seesCosts) {
            $group = ! empty($data['id']) ? self::siblings(Cover::findOrFail($data['id'])) : collect();
            $free = $group->filter(fn ($c) => ! in_array((string) $c->size, self::SIZES, true))->values();
            $ids = [];
            // 147 first: a colour that was kept without a size becomes the 147 one.
            foreach (array_reverse(self::SIZES) as $size) {
                $qty = $stock[$size] ?? null;
                $cover = $group->first(fn ($c) => (string) $c->size === $size);
                if (! $cover && $free->isNotEmpty()) {
                    $cover = $free->shift();   // a colour kept without a size becomes this size
                }
                if (! $cover) {
                    if ($qty === null) {
                        continue;   // no such size, and none asked for
                    }
                    $cover = new Cover;
                    $cover->position = (int) Cover::max('position') + 1;
                    $cover->cost = 0;
                }
                $cover->name = $data['name'];
                $cover->line = $data['line'];
                $cover->color = $data['color'] ?? null;
                $cover->finish = $data['finish'];
                $cover->design = ($data['design'] ?? '') !== '' ? $data['design'] : null;
                $cover->size = $size;
                if ($seesCosts && array_key_exists('cost', $data) && $data['cost'] !== null) {
                    $cover->cost = $data['cost'];
                }
                if (array_key_exists('reorderThreshold', $data) && $data['reorderThreshold'] !== null) {
                    $cover->reorder_threshold = $data['reorderThreshold'];
                }
                if ($qty !== null) {
                    $cover->stock_on_hand = $qty;
                }
                if ($request->has('imageData')) {
                    $cover->image_data = $data['imageData'];
                }
                BigValues::save($cover, ['image_data']);
                $ids[] = (string) $cover->id;
            }

            return $ids;
        });

        return response()->json(['ok' => true, 'id' => $ids[0] ?? null, 'ids' => $ids]);
    }
}
