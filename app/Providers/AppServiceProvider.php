<?php

namespace App\Providers;

use App\Support\History;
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
    }
}
