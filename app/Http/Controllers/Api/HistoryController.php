<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\History;
use Illuminate\Http\Request;
use RuntimeException;

/** The Undo and Redo buttons: each person steps back and forward through their own changes. */
class HistoryController extends Controller
{
    public function undo(Request $request)
    {
        return $this->step($request, true);
    }

    public function redo(Request $request)
    {
        return $this->step($request, false);
    }

    private function step(Request $request, bool $back)
    {
        $id = $request->user()->id;
        $entry = $back ? History::nextUndo($id) : History::nextRedo($id);
        if (! $entry) {
            return response()->json(['message' => $back ? 'Nothing to undo.' : 'Nothing to redo.'], 409);
        }
        try {
            History::apply($entry, $back);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 409);
        }

        return response()->json(['ok' => true, 'message' => ($back ? 'Undone: ' : 'Redone: ').$entry->label] + self::state($id));
    }

    /** What the buttons show: the next step back and forward. */
    public static function state(int $userId): array
    {
        return ['history' => ['undo' => History::nextUndo($userId)?->label, 'redo' => History::nextRedo($userId)?->label]];
    }
}
