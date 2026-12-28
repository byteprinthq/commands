<?php

declare(strict_types=1);

namespace ConsoleTools;

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Schema;
use Pterodactyl\Events\Extensions\ExtensionRemoved;
use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition as Setting;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;

final class ConsoleToolsProvider extends ExtensionProvider
{
    public function boot(): void
    {
        Named::orStop($this->id(), $this->extensionPath());
        $this->loadExtensionTranslations();
        $loader = $this->app->make('translator')->getLoader();
        if ($loader instanceof \Illuminate\Translation\FileLoader) {
            // The panel's activity log only reads its own files.
            $loader->addPath($this->extensionPath('resources', 'activity'));
        }
        $say = fn (string $key): string => (string) trans("ext-commands::settings.$key");
        $this->registerPermissions($say('rights'), ['shared' => $say('right_shared')]);
        $this->registerSettings(new ExtensionSettingsDefinition($this->settings(), [
            Setting::make('lines', 'lines', 5000, ['integer', 'between:500,20000'])->field('number')->label($say('lines'))->help($say('lines_help'))->frontend()->frontendType('number'),
            Setting::make('side', 'side', true, ['boolean'])->field('toggle')->label($say('side'))->help($say('side_help'))->frontend()->frontendType('boolean'),
            Setting::make('own', 'own', true, ['boolean'])->field('toggle')->label($say('own'))->help($say('own_help')),
        ]));
        // Only for our own addresses: routes nobody asks for make every page of the panel slower.
        if (OwnRoutes::needed($this->id())) {
            $this->registerApiRoutes();
        }
        // The menu of every server asks this: it goes along with the panel's own answer.
        Along::with($this->id(), fn (User $user, Server $server): array => ['small' => (bool) Allowed::limit($server, 'small', true), 'links' => Allowed::open($server) ? rescue(fn (): array => Link::of($server), []) : []]);
        $this->registerSchedule(function (Schedule $schedule): void {
            $schedule->call(Run::tidy(...))->everyFiveMinutes()->name('commands:tidy')->withoutOverlapping(5);
        });
        // The panel takes settings and rights back by itself, but not tables. The files are gone by then, so nothing of them is used here.
        Event::listen(static function (ExtensionRemoved $event): void {
            if ($event->identifier === 'commands') {
                Schema::dropIfExists('commands_links');
                Schema::dropIfExists('commands_runs');
                Schema::dropIfExists('commands_buttons');
                DB::table('migrations')->where('migration', 'like', '%_create_commands_tables')->orWhere('migration', 'like', '%_create_commands_links_table')->delete();
            }
        });
    }
}
