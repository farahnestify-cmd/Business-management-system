<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BackupMail extends Model
{
    protected $table = 'backup_mail';

    protected $guarded = [];

    protected $casts = ['enabled' => 'boolean', 'password' => 'encrypted', 'last_sent_at' => 'datetime', 'last_error_at' => 'datetime'];

    public static function current(): self
    {
        return self::query()->first() ?? self::create([])->fresh();
    }

    public function ready(): bool
    {
        return $this->enabled && $this->recipient && $this->host && $this->username && $this->password;
    }

    /** What the settings page shows: never the password itself. */
    public function toApi(): array
    {
        return [
            'enabled' => (bool) $this->enabled,
            'recipient' => (string) $this->recipient,
            'host' => (string) $this->host,
            'port' => (int) $this->port,
            'security' => $this->security ?: 'ssl',
            'username' => (string) $this->username,
            'hasPassword' => (bool) $this->password,
            'fromAddress' => (string) $this->from_address,
            'lastSentName' => $this->last_sent_name,
            'lastSentAt' => optional($this->last_sent_at)->toIso8601String(),
            'lastError' => $this->last_error,
            'lastErrorAt' => optional($this->last_error_at)->toIso8601String(),
        ];
    }
}
