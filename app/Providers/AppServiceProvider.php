<?php

namespace App\Providers;

use App\Support\History;
use Illuminate\Database\Events\MigrationsEnded;
use Illuminate\Database\Events\MigrationsStarted;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Every row a change request touches is noted for undo/redo (App\Support\History).
        Event::listen('eloquent.created: *', fn ($event, $models) => History::note($models[0], 'created'));
        Event::listen('eloquent.updating: *', fn ($event, $models) => History::note($models[0], 'updating'));
        Event::listen('eloquent.deleting: *', fn ($event, $models) => History::note($models[0], 'deleting'));

        // The tables changed: undo/redo reads their links afresh.
        Event::listen(MigrationsEnded::class, fn () => History::forgetForeignKeys());

        // MariaDB 10.4 (XAMPP) crashes on some updates of rows from before an "instant"
        // ADD COLUMN, so new columns are added by copying the table instead.
        Event::listen(MigrationsStarted::class, function () {
            try {
                if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)
                    && str_contains(strtolower((string) DB::selectOne('SELECT VERSION() AS v')->v), 'mariadb')) {
                    DB::statement("SET SESSION alter_algorithm = 'COPY'");
                }
            } catch (\Throwable $e) {
                // Not MariaDB, or a version without the setting: nothing to do.
            }
        });
    }
}
