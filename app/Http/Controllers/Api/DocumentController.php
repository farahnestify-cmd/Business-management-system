<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CompanySetting;
use App\Models\Transaction;
use Illuminate\Http\Request;

/**
 * Every document that is downloaded is also kept on the computer the system runs on:
 * <folder>/<client>/<file>.pdf, the folder being "Price offers" next to the app
 * unless the owner chose another one.
 */
class DocumentController extends Controller
{
    public static function folder(): string
    {
        $set = trim((string) CompanySetting::current()->documents_folder);

        return $set !== '' ? rtrim($set, '\\/') : dirname(base_path()).DIRECTORY_SEPARATOR.'Price offers';
    }

    /** A name Windows accepts for a folder or a file (Arabic letters stay). */
    public static function safeName(string $name, string $fallback): string
    {
        $name = preg_replace('/[\\\\\/:*?"<>|\x00-\x1F]+/u', ' ', $name);
        $name = trim(preg_replace('/\s+/u', ' ', $name), " .");

        return $name !== '' ? mb_substr($name, 0, 150) : $fallback;
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'transactionId' => 'required|integer|exists:transactions,id',
            'fileName' => 'required|string|max:255',
            'pdf' => 'required|string',
        ]);
        $t = Transaction::findOrFail($data['transactionId']);
        $pdf = base64_decode(preg_replace('#^data:[^,]*,#', '', $data['pdf']), true);
        if ($pdf === false || ! str_starts_with($pdf, '%PDF') || strlen($pdf) > 40 * 1024 * 1024) {
            return response()->json(['message' => 'That is not a PDF the system can keep.'], 422);
        }
        $dir = self::folder().DIRECTORY_SEPARATOR.self::safeName((string) $t->client_name, 'Client');
        $file = self::safeName(preg_replace('/\.pdf$/i', '', $data['fileName']), 'Document').'.pdf';
        if (! is_dir($dir) && ! @mkdir($dir, 0775, true) && ! is_dir($dir)) {
            return response()->json(['message' => 'Could not make the folder '.$dir.'. Check the folder in Company settings.'], 500);
        }
        if (@file_put_contents($dir.DIRECTORY_SEPARATOR.$file, $pdf) === false) {
            return response()->json(['message' => 'Could not save '.$file.' in '.$dir.'. Is the file open in another program?'], 500);
        }

        return response()->json(['ok' => true, 'folder' => $dir, 'file' => $file]);
    }

    /** The owner chooses the folder (empty: back to "Price offers" next to the app). */
    public function setFolder(Request $request)
    {
        $data = $request->validate(['folder' => 'nullable|string|max:500']);
        $folder = trim((string) ($data['folder'] ?? ''));
        CompanySetting::current()->update(['documents_folder' => $folder !== '' ? $folder : null]);
        $dir = self::folder();
        if (! is_dir($dir) && ! @mkdir($dir, 0775, true) && ! is_dir($dir)) {
            return response()->json(['message' => 'Saved, but the folder '.$dir.' could not be made. Check the path.'], 422);
        }

        return response()->json(['ok' => true, 'folder' => $dir]);
    }
}
