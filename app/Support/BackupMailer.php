<?php

namespace App\Support;

use App\Models\BackupMail;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * Sends a backup copy away from this computer, by email, so a broken or
 * stolen machine does not take the backups with it.
 */
class BackupMailer
{
    /** A mail is kept under this size; most mail servers refuse attachments above ~25 MB. */
    private const LIMIT = 20 * 1024 * 1024;

    /** Send one backup kept on the server. Returns null when sent, or why it was not. */
    public static function send(string $name): ?string
    {
        $cfg = BackupMail::current();
        if (! $cfg->ready()) {
            return 'Fill in the mail server first.';
        }
        $path = Backups::path($name);
        if (! $path) {
            return 'That backup is no longer on the server.';
        }

        try {
            // Compressed: a backup is mostly text and pictures in text, so it shrinks a lot.
            $zipped = gzencode((string) file_get_contents($path), 9);
            if (strlen($zipped) > self::LIMIT) {
                throw new \RuntimeException('The backup is '.round(strlen($zipped) / 1048576).' MB even compressed, more than email can carry. Download it and keep it on a USB stick or Google Drive instead.');
            }
            config(['mail.mailers.nestify_backup' => [
                'transport' => 'smtp',
                'scheme' => $cfg->security === 'tls' ? 'smtp' : 'smtps',
                'host' => $cfg->host,
                'port' => (int) $cfg->port,
                'username' => $cfg->username,
                'password' => $cfg->password,
                'timeout' => 30,
            ]]);
            $from = $cfg->from_address ?: $cfg->username;
            $made = substr($name, -22, 17);
            Mail::mailer('nestify_backup')->raw(
                "A backup of the nestify system is attached ($name).\n\n".
                "Keep this email. To bring the data back: Company settings > Your data > Restore from a backup, and choose the attached file (it can stay compressed, .json.gz).\n",
                function ($m) use ($cfg, $from, $name, $zipped, $made) {
                    $m->from($from, 'nestify backups')->to($cfg->recipient)
                        ->subject('nestify backup · '.$made)
                        ->attachData($zipped, $name.'.gz', ['mime' => 'application/gzip']);
                }
            );
        } catch (Throwable $e) {
            $cfg->update(['last_error' => self::plain($e->getMessage()), 'last_error_at' => now()]);

            return self::plain($e->getMessage());
        }

        $cfg->update(['last_sent_name' => $name, 'last_sent_at' => now(), 'last_error' => null, 'last_error_at' => null]);

        return null;
    }

    /** The newest automatic backup has not been emailed yet (and the last try was not a moment ago). */
    public static function pending(): ?string
    {
        $cfg = BackupMail::current();
        $latest = Backups::latestAuto();
        if (! $cfg->ready() || ! $latest || $latest['name'] === $cfg->last_sent_name) {
            return null;
        }
        if ($cfg->last_error_at && $cfg->last_error_at->gt(now()->subHour())) {
            return null;
        }

        return $latest['name'];
    }

    /** Mail servers answer in long technical lines; the first line says what went wrong. */
    private static function plain(string $message): string
    {
        $line = trim(strtok($message, "\n"));
        if (stripos($message, 'authenticat') !== false || str_contains($message, '535')) {
            return 'The mail server did not accept the email address or password. '.$line;
        }
        if (stripos($message, 'Connection could not be established') !== false || stripos($message, 'timed out') !== false) {
            return 'Could not reach the mail server. Check the server name and port (465 with SSL, or 587 with TLS). '.$line;
        }

        return $line;
    }
}
