<?php

// With Plans and without: docker cp . <panel>:/tmp/wire-commands && docker exec <panel> php /tmp/wire-commands/tests/plans.php
// On the first server of the panel. Where the extension is not installed its tables are made for the test and dropped again.
declare(strict_types=1);

use ConsoleTools\Allowed;
use ConsoleTools\Command;
use ConsoleTools\CommandsController;
use ConsoleTools\Refused;
use ConsoleTools\Run;
use ConsoleTools\RunsController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Plans\Plans;
use Pterodactyl\Models\Server;

require __DIR__.'/stand.php';

$made = ! Schema::hasTable('commands_buttons');
if ($made) {
    $migrations = array_map(fn (string $file): object => require $file, glob(__DIR__.'/../database/migrations/*.php'));
    array_walk($migrations, fn (object $one) => $one->up());
}
$server = Server::query()->orderBy('id')->firstOrFail();
$user = $server->user;
auth()->setUser($user);
$add = function (int $count = 1) use ($server, $user): array {
    $one = ['name' => 'wire test', 'icon' => null, 'tone' => 'plain', 'section' => null, 'ask' => false, 'steps' => [['run' => 'list', 'wait' => 0]], 'fields' => []];
    $request = Request::create('/', 'POST', server: ['CONTENT_TYPE' => 'application/json'], content: json_encode(['commands' => array_fill(0, $count, $one), 'scope' => 'server']));
    $request->setUserResolver(fn () => $user);
    app()->instance('request', $request);
    try {
        return [app(CommandsController::class)->add($request, $server)->getStatusCode(), null];
    } catch (Refused $refused) {
        return [$refused->status, [$refused->getMessage(), $refused->about['most'] ?? null]];
    }
};
$mine = fn () => Command::query()->where('server_id', $server->id)->where('name', 'wire test');

if (($argv[1] ?? '') === 'one') {
    installed(true);
    Plans::$limits = ['buttons' => (int) $argv[3]];
    time_sleep_until((float) $argv[2]);
    echo $add()[0];
    exit;
}

try {
    $mine()->delete();
    $before = Command::query()->where('server_id', $server->id)->count();
    Plans::$open = false;
    Plans::$limits = ['buttons' => 1, 'small' => false];
    installed(false);
    is('without Plans: open', true, Allowed::open($server));
    is('without Plans: no limit', 201, $add(3)[0]);
    is('without Plans: small console', true, app(CommandsController::class)->small($server)->getData(true)['small']);
    $mine()->delete();

    installed(true);
    Plans::$open = true;
    Plans::$limits = [];
    is('plan defaults: no limit, small console', [201, true], [$add(3)[0], app(CommandsController::class)->small($server)->getData(true)['small']]);
    $mine()->delete();

    Plans::$limits = ['buttons' => $before + 2, 'small' => false];
    is('small console left out', false, app(CommandsController::class)->small($server)->getData(true)['small']);
    is('three at once do not fit', [409, ['planned', $before + 2]], $add(3));
    is('nothing was made of them', 0, $mine()->count());
    is('two fit', 201, $add(2)[0]);
    is('the next is refused with the number', [409, ['planned', $before + 2]], $add());
    Plans::$limits = ['buttons' => 1];
    is('lowered: what exists stays', 2, $mine()->count());
    is('lowered: no new one', 409, $add()[0]);
    $mine()->delete();

    $both = twice(__FILE__, [$before + 1]);
    sort($both);
    is('two at once', [['201', '409'], 1], [$both, $mine()->count()]);

    // What is on its way can be stopped by the account route, which Plans does not close.
    installed(true);
    Plans::$open = false;
    $run = Run::query()->create(['server_id' => $server->id, 'user_id' => $user->id, 'user_name' => $user->username, 'name' => 'wire test', 'lines' => [['run' => 'list', 'wait' => 60]], 'next' => 0, 'status' => 'running', 'due_at' => now()->addMinutes(5)]);
    $request = Request::create('/', 'POST');
    $request->setUserResolver(fn () => $user);
    $listed = array_column(app(RunsController::class)->waiting($request, $server->uuid)->getData(true)['runs'], 'id');
    is('closed: the waiting run is listed', true, in_array($run->id, $listed, true));
    app(RunsController::class)->halt($request, $server->uuid, $run->id);
    is('closed: and can be stopped', 'stopped', $run->fresh()->status);
    $run->delete();
    Plans::$open = true;

    installed(true);
    $guess = fn (string $name): ?string => ConsoleTools\Game::of($server->egg->replicate()->forceFill(['name' => $name, 'startup' => './run', 'features' => []]))->id;
    foreach (['Counter-Strike 2' => 'cs2', 'Terraria TShock' => 'tshock', 'Vanilla Terraria' => null, 'FiveM' => 'fivem', 'Vanilla Bedrock' => 'bedrock', 'Paper Geyser Bedrock' => null, "Garry's Mod" => 'source'] as $name => $game) {
        is("game of $name", $game, $guess($name));
    }
} finally {
    $mine()->delete();
    if ($made) {
        array_walk($migrations, fn (object $one) => $one->down());
    }
}
done();
