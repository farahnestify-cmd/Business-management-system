<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use App\Support\Permissions;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'password',
        'role',
        'permissions',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'permissions' => 'array',
        ];
    }

    private ?array $access = null;

    /** The account's level in each area (see App\Support\Permissions). */
    public function access(): array
    {
        return $this->access ??= Permissions::for($this);
    }

    /** At least this level in this area: 1 to see it, 2 to change it. */
    public function hasAccess(string $area, int $level = 1): bool
    {
        return ($this->access()[$area] ?? 0) >= $level;
    }

    /** The one region this account is kept to in an area, or null for all of them. */
    public function regionFor(string $area): ?string
    {
        return Permissions::regions($this)[$area] ?? null;
    }

    /** Is this account kept to the records it made itself in this area? */
    public function ownOnly(string $area): bool
    {
        return in_array($area, Permissions::own($this), true);
    }

    /** May this account work with a record of this region in this area? */
    public function inRegion(string $area, ?string $region): bool
    {
        $only = $this->regionFor($area);

        return $only === null || $only === $region;
    }

    /** Cost prices and margins. */
    public function seesCosts(): bool
    {
        return $this->hasAccess('costs', 1);
    }

    public function isOwner(): bool
    {
        return $this->role === 'owner';
    }

    public function toApi(): array
    {
        return [
            'id' => (string) $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'role' => $this->role,
            'permissions' => $this->permissions,   // what was set for this account (null: its role's)
            'access' => $this->access(),           // what it ends up with
            'regions' => (object) Permissions::regions($this), // areas kept to one region
            'own' => Permissions::own($this),                  // areas kept to its own records
        ];
    }
}
