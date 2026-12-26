<?php

// Everything through the real panel, its worker and a real node, on a server and an egg of its own that are deleted again.
// The server is tests/echo.py, which only pretends to be a game: docker build -t byteprint-echo-test:1 tests
// docker cp . <panel>:/tmp/cmdt && docker exec <panel> php /tmp/cmdt/tests/panel.php [keep|clean]
declare(strict_types=1);

use ConsoleTools\Command;
use ConsoleTools\Run;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Pterodactyl\Contracts\Servers\CreatesServers;
use Pterodactyl\Contracts\Servers\DeletesServers;
use Pterodactyl\Facades\Daemon;
use Pterodactyl\Facades\Extensions;
use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\EggVariable;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\Subuser;
use Pterodactyl\Models\User;

require '/app/vendor/autoload.php';
$app = require '/app/bootstrap/app.php';
$kernel = $app->make(Kernel::class);
$kernel->bootstrap();
$app->bind(Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class, fn () => new class
{
    public function handle($request, $next)
    {
        return $next($request);
    }
});

$wrong = $asked = 0;
$is = function (string $what, mixed $want, mixed $got) use (&$wrong, &$asked): void {
    $asked++;
    if ($want !== $got) {
        $wrong++;
        echo "WRONG $what: wanted ", json_encode($want, JSON_UNESCAPED_UNICODE), ', got ', json_encode($got, JSON_UNESCAPED_UNICODE), "\n";
    }
};
$last = null;
$server = null;
$call = function (?User $user, string $method, string $path, array $body = []) use ($app, $kernel, &$last): int {
    $app->forgetScopedInstances();
    $request = Request::create($path, $method, $method === 'GET' ? $body : [], server: ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json'], content: $method === 'GET' ? null : json_encode($body));
    $app->instance('request', $request);
    $app['auth']->forgetGuards();
    if ($user) {
        $app['auth']->guard('web')->setUser($user->fresh());
    }
    $last = $kernel->handle($request);
    if ($last->getStatusCode() >= 500 && ! str_contains((string) $last->getContent(), '"stop"')) {
        echo "$method $path: ", substr((string) $last->getContent(), 0, 700), "\n";
    }

    return $last->getStatusCode();
};
$ask = function (?User $user, string $method, string $path, array $body = []) use ($call, &$server): int {
    return $call($user, $method, "/api/client/servers/$server->uuid/extensions/commands$path", $body);
};
$json = function (?string $key = null) use (&$last): mixed {
    return data_get(json_decode((string) $last->getContent(), true), $key);
};
$until = function (callable $good, int $seconds = 60): bool {
    for ($end = time() + $seconds; time() < $end; usleep(300_000)) {
        if ($good()) {
            return true;
        }
    }

    return false;
};
$clean = function (): void {
    foreach (Server::query()->where('name', 'like', 'Console test%')->get() as $old) {
        app(DeletesServers::class)->withForce()->delete($old);
    }
    foreach (Egg::query()->where('name', 'like', 'Console test%')->get() as $egg) {
        Command::query()->where('egg_id', $egg->id)->delete();
        EggVariable::query()->where('egg_id', $egg->id)->delete();
        $egg->delete();
    }
    User::query()->where('username', 'like', 'cmdt-%')->delete();
    Allocation::query()->where('ip_alias', 'cmdt-test')->delete();
};
// Two people press at the same moment: this file calls itself, see below.
if (($argv[1] ?? '') === 'press') {
    $server = Server::query()->where('uuid', $argv[3])->firstOrFail();
    usleep((int) max(0, ((float) $argv[6] - microtime(true)) * 1_000_000));
    echo $ask(User::query()->findOrFail((int) $argv[2]), 'POST', "/$argv[4]/run", ['press' => $argv[5]]), ' ', $last->getContent();
    exit;
}
$clean();
if (($argv[1] ?? '') === 'clean') {
    exit("Cleaned.\n");
}

$admin = User::query()->where('username', 'admin')->firstOrFail();
$person = fn (string $name): User => User::query()->forceCreate(['uuid' => (string) Str::uuid(), 'username' => "cmdt-$name", 'email' => "cmdt-$name@example.test", 'name_first' => 'Console', 'name_last' => $name, 'password' => $admin->password, 'language' => 'en', 'root_admin' => false]);
[$owner, $full, $sender, $viewer, $stranger] = array_map($person, ['owner', 'full', 'sender', 'viewer', 'stranger']);
$base = Egg::query()->where('name', 'Test game')->firstOrFail();
$eggs = [];
foreach (['Console test Paper', 'Console test Rust'] as $name) {
    $egg = $base->replicate();
    $egg->forceFill(['uuid' => (string) Str::uuid(), 'name' => $name, 'docker_images' => ['Test' => '~byteprint-echo-test:1'], 'startup' => 'python /echo.py', 'script_install' => "#!/bin/bash\n"])->save();
    $eggs[] = $egg;
}
[$paper, $rust] = $eggs;
$place = Allocation::query()->forceCreate(['node_id' => Node::query()->value('id'), 'ip' => '127.0.0.1', 'ip_alias' => 'cmdt-test', 'port' => 47835]);
$server = app(CreatesServers::class)->create(['name' => 'Console test', 'description' => '', 'owner_id' => $owner->id, 'egg_id' => $paper->id, 'image' => '~byteprint-echo-test:1', 'startup' => 'python /echo.py', 'environment' => [],
    'memory' => 256, 'swap' => 0, 'disk' => 500, 'io' => 500, 'cpu' => 200, 'database_limit' => 0, 'allocation_limit' => 1, 'backup_limit' => 0, 'allocation_id' => $place->id]);
foreach ([[$full, ['control.console', 'control.start', 'control.stop', 'control.restart', 'ext.commands.shared']], [$sender, ['control.console']], [$viewer, ['ext.commands.shared']]] as [$user, $rights]) {
    Subuser::query()->forceCreate(['user_id' => $user->id, 'server_id' => $server->id, 'permissions' => ['websocket.connect', ...$rights]]);
}
$settings = Extensions::settings('commands');
$before = $settings->all();

$one = fn (string $name, array|string $steps, array $more = []): array => ['name' => $name, 'steps' => array_map(fn ($step) => is_array($step) ? ['run' => $step[0], 'wait' => $step[1]] : ['run' => $step, 'wait' => 0], (array) $steps)] + $more;
$field = fn (string $key, string $type = 'text', array $more = []): array => ['key' => $key, 'label' => ucfirst($key), 'type' => $type] + $more;

try {
    $is('installed', true, $until(fn (): bool => $server->fresh()->status === null, 90));
    $server = $server->fresh();
    $files = Daemon::server($server)->files();
    $state = fn (): string => (string) (json_decode((string) json_encode(Daemon::server($server)->details()), true)['state'] ?? '');
    /** @return list<string> what the game heard, without the times */
    $heard = fn (): array => array_map(fn (string $line): string => explode(' ', $line, 2)[1] ?? '', array_filter(explode("\n", trim((string) rescue(fn () => $files->getContent('/heard.txt'), '', false)))));
    $times = fn (): array => array_map(floatval(...), array_filter(explode("\n", trim((string) rescue(fn () => $files->getContent('/heard.txt'), '', false)))));

    // Who gets in, on every route.
    $is('add', 201, $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [$one('Say', 'say {message}', ['fields' => [$field('message')]])]]));
    $say = $json('commands.0.id');
    $body = ['scope' => 'server', 'commands' => [$one('No', 'list')]];
    foreach ([['GET', '', []], ['GET', '/runs', []], ['POST', '', $body], ['PUT', '/order', ['scope' => 'server', 'ids' => [$say]]], ['PUT', "/$say", $one('No', 'list')], ['POST', "/$say/run", ['values' => ['message' => 'no']]], ['POST', '/runs/1/stop', []], ['DELETE', "/$say", []]] as [$method, $path, $data]) {
        $is("$method $path signed out", 401, $ask(null, $method, $path, $data));
        $is("$method $path stranger", 404, $ask($stranger, $method, $path, $data));
        $is("$method $path without the console right", 403, $ask($viewer, $method, $path, $data));
    }
    foreach ([['POST', '', $body], ['PUT', '/order', ['scope' => 'server', 'ids' => [$say]]], ['PUT', "/$say", $one('No', 'list')], ['DELETE', "/$say", []]] as [$method, $path, $data]) {
        $is("$method $path without the right to change shared ones", 403, $ask($sender, $method, $path, $data));
    }
    $is('list for a sender', 200, $ask($sender, 'GET', ''));
    $is('what a sender may', ['run' => true, 'mine' => true, 'server' => false], $json('can'));
    $is('game', 'minecraft', $json('game'));
    $is('nothing was changed', ['Say'], array_column($json('commands'), 'name'));
    $is('admin gets in', 200, $ask($admin, 'GET', ''));

    // Mine are only mine.
    $is('own', 201, $ask($sender, 'POST', '', ['scope' => 'mine', 'commands' => [$one('Mine', 'list')]]));
    $mine = $json('commands.0.id');
    $ask($full, 'GET', '');
    $is('others do not see it', false, in_array($mine, array_column($json('commands'), 'id'), true));
    foreach ([['PUT', "/$mine", $one('Taken', 'stop')], ['DELETE', "/$mine", []], ['POST', "/$mine/run", []]] as [$method, $path, $data]) {
        $is("$method somebody else's", 404, $ask($full, $method, $path, $data));
        $is("$method somebody else's as admin", 404, $ask($admin, $method, $path, $data));
    }
    $is('ordering with a foreign id', 200, $ask($full, 'PUT', '/order', ['scope' => 'server', 'ids' => [$mine, $say]]));
    $is('foreign one stays as it is', 'mine', Command::query()->find($mine)?->scope);
    $is('scope of the egg from a server', 422, $ask($admin, 'POST', '', ['scope' => 'egg', 'commands' => [$one('No', 'list')]]));

    // Wrong input.
    foreach ([
        'no name' => $one('', 'list'), 'name in two lines' => $one("a\nb", 'list'), 'long name' => $one(str_repeat('a', 61), 'list'), 'no steps' => ['name' => 'a', 'steps' => []], 'empty step' => $one('a', ''),
        'two lines in a step' => $one('a', "say hi\nstop"), 'carriage return' => $one('a', "say hi\rstop"), 'line separator' => $one('a', "say hi\u{2028}stop"), 'nul' => $one('a', "say hi\0stop"),
        'long step' => $one('a', str_repeat('a', 1001)), 'many steps' => $one('a', array_fill(0, 21, 'list')), 'long pause' => $one('a', ['list', ['list', 3601]]), 'pause back' => $one('a', ['list', ['list', -1]]),
        'icon' => $one('a', 'list', ['icon' => '<svg>']), 'tone' => $one('a', 'list', ['tone' => 'gold']), 'type' => $one('a', 'say {x}', ['fields' => [$field('x', 'file')]]), 'key' => $one('a', 'say {x}', ['fields' => [$field('X y')]]),
        'choice without choices' => $one('a', 'say {x}', ['fields' => [$field('x', 'choice')]]), 'twice the same' => $one('a', 'say {x}', ['fields' => [$field('x'), $field('x')]]), 'steps as text' => ['name' => 'a', 'steps' => 'list'],
    ] as $what => $bad) {
        $is("refused: $what", 422, $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [$bad]]));
        $is("refused on change: $what", 422, $ask($full, 'PUT', "/$say", $bad));
    }
    $is('import with one bad', 422, $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [$one('Good', 'list'), $one('Bad', "a\nb")]]));
    $is('says which', ['import', 2, 'Bad'], [$json('stop'), $json('about.number'), $json('about.name')]);
    $is('nothing of it came in', 1, Command::query()->where('server_id', $server->id)->where('scope', 'server')->count());
    $is('too many at once', 422, $ask($full, 'POST', '', ['scope' => 'server', 'commands' => array_fill(0, 101, $one('a', 'list'))]));

    // Order, change, delete and bring back.
    $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [$one('Two', 'two'), $one('Three', 'three')]]);
    [$two, $three] = array_column($json('commands'), 'id');
    $names = function () use ($ask, $json, $full): array {
        $ask($full, 'GET', '');

        return array_column(array_filter($json('commands'), fn (array $c): bool => $c['scope'] === 'server'), 'name');
    };
    $ask($full, 'PUT', '/order', ['scope' => 'server', 'ids' => [$three, $say, $two]]);
    $is('order', ['Three', 'Say', 'Two'], $names());
    $ask($full, 'DELETE', "/$say");
    $at = $json('at');
    $is('deleted', ['Three', 'Two'], $names());
    $ask($full, 'POST', '', ['scope' => 'server', 'at' => $at, 'commands' => [$one('Say', 'say {message}', ['fields' => [$field('message')]])]]);
    $say = $json('commands.0.id');
    $is('back in its place', ['Three', 'Say', 'Two'], $names());
    $is('changed', 200, $ask($full, 'PUT', "/$two", $one('Zwei', 'two', ['tone' => 'bad', 'section' => 'Test', 'fields' => [$field('unused')]])));
    $is('a question without a place is dropped', [], $json('fields'));

    // Off: refused with a reason.
    $is('off', 'offline', $ask($full, 'POST', "/$two/run", []) ? $json('stop') : null);

    Daemon::server($server)->power('start');
    $is('runs', true, $until(fn (): bool => $state() === 'running', 40));

    // Sending, with values that try to be more than a value.
    $run = fn (int $id, array $values = [], bool $sure = false, ?User $as = null): int => $ask($as ?? $full, 'POST', "/$id/run", ['values' => $values, 'sure' => $sure]);
    $is('sent', 200, $run($say, ['message' => 'hello  world ; stop']));
    $is('sent one', 1, $json('sent'));
    $is('heard', true, $until(fn (): bool => $heard() === ['say hello  world ; stop'], 10));
    foreach (["hi\nstop", "hi\rstop", "hi\u{2028}stop", "hi\0stop", "hi\u{0085}stop"] as $evil) {
        $is('second line '.json_encode($evil), [422, 'value_text'], [$run($say, ['message' => $evil], true), $json('stop')]);
    }
    $is('empty', [422, 'value_empty'], [$run($say), $json('stop')]);
    $is('array as value', [422, 'value_text'], [$run($say, ['message' => ['a']]), $json('stop')]);
    $is('too long', [422, 'value_text'], [$run($say, ['message' => str_repeat('a', 201)]), $json('stop')]);
    $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [
        $one('All', 'give {player} {item} {count}', ['fields' => [$field('player', 'player'), $field('item', 'choice', ['choices' => ['stone', 'dirt']]), $field('count', 'number', ['min' => 1, 'max' => 64])]]),
        $one('Free', '{word} now', ['fields' => [$field('word')]]), $one('Stop', 'stop'), $one('Asks', 'list', ['ask' => true]),
        $one('Run', ['first', ['second', 0], ['third', 2], ['fourth', 7]]), $one('Long', ['begin', ['never', 30]]), $one('Nest', '{a}', ['fields' => [$field('a'), $field('b')]]),
    ]]);
    [$all, $free, $stop, $asks, $steps, $long, $nest] = array_column($json('commands'), 'id');
    $is('player', [422, 'value_player'], [$run($all, ['player' => 'Alma stop', 'item' => 'stone', 'count' => 1]), $json('stop')]);
    $is('choice', [422, 'value_choice'], [$run($all, ['player' => 'Alma', 'item' => 'gold', 'count' => 1]), $json('stop')]);
    $is('number', [422, 'value_number'], [$run($all, ['player' => 'Alma', 'item' => 'stone', 'count' => '1e3']), $json('stop')]);
    $is('range', [422, 'value_range'], [$run($all, ['player' => 'Alma', 'item' => 'stone', 'count' => 65]), $json('stop')]);
    $is('all right', [200, 1], [$run($all, ['player' => 'Alma', 'item' => 'stone', 'count' => 64]), $json('sent')]);
    $is('a place in a value stays text', [200, 1], [$run($nest, ['a' => 'x{b}{a}', 'b' => 'no']), $json('sent')]);

    // Dangerous ones ask first, also when the value makes them so.
    foreach ([[$stop, []], [$free, ['word' => 'stop']], [$free, ['word' => '/minecraft:op Alma']], [$free, ['word' => 'execute as Alma run stop']]] as [$id, $values]) {
        $is('asks: '.json_encode($values), [200, true, null], [$run($id, $values), $json('danger'), $json('sent')]);
    }
    $is('harmless word goes', [200, 1], [$run($free, ['word' => 'stopwatch']), $json('sent')]);
    $is('own question', [false, 'list'], [$run($asks) ? $json('danger') : null, $json('ask.0.run')]);
    $is('own question answered', 1, $run($asks, [], true) ? $json('sent') : null);
    $is('heard in this order', true, $until(fn (): bool => $heard() === ['say hello  world ; stop', 'give Alma stone 64', 'x{b}{a}', 'stopwatch now', 'list'], 10));

    // Signs that nobody sees do not hide a dangerous word, and line ends at the edge of a value are not cut off quietly.
    foreach (["\u{A0}stop", "\u{200B}stop", "stop\u{A0}", "\u{3000}/minecraft:stop"] as $hiding) {
        $is('asks: '.json_encode($hiding), true, $run($free, ['word' => $hiding]) ? $json('danger') : null);
    }
    $is('line end at the edge', [422, 'value_text'], [$run($say, ['message' => "hi\u{85}"]), $json('stop')]);
    $is('a question named constructor', 201, $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [$one('Odd', 'say {constructor}', ['fields' => [$field('constructor')]])]]));

    // A secret answer is sent, and written down nowhere.
    $logged = (int) DB::table('activity_logs')->max('id');
    $count = count($heard());
    $is('secret behind a pause', 422, $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [$one('No', ['list', ['login {word}', 2]], ['fields' => [$field('word', 'text', ['secret' => true])]])]]));
    $is('secret', 201, $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [$one('Secret', ['login {word}', ['after', 6]], ['fields' => [$field('word', 'text', ['secret' => true, 'usual' => 'x'])]]), $one('Secret stop', 'stop {word}', ['fields' => [$field('word', 'text', ['secret' => true])]])]]));
    $is('no usual answer is kept', [true, null], [$json('commands.0.fields.0.secret'), $json('commands.0.fields.0.usual')]);
    [$secret, $asksSecret] = array_column($json('commands'), 'id');
    $is('the question back holds no secret', 'stop [hidden]', $run($asksSecret, ['word' => 'hunter2']) ? $json('ask.0.run') : null);
    $is('secret sent', 200, $run($secret, ['word' => 'hunter2']));
    $is('told without it', false, str_contains((string) $last->getContent(), 'hunter2'));
    $ask($sender, 'GET', '/runs');
    $is('others are told without it', false, str_contains((string) $last->getContent(), 'hunter2'));
    $is('the server gets it', true, $until(fn (): bool => ($heard()[$count] ?? '') === 'login hunter2', 10));
    $is('not in the table', 0, DB::table('commands_runs')->where('lines', 'like', '%hunter2%')->count());
    $is('not in the log', 0, DB::table('activity_logs')->where('id', '>', $logged)->where('properties', 'like', '%hunter2%')->count());
    $is('the log says hidden', true, DB::table('activity_logs')->where('properties', 'like', '%login [hidden]%')->exists());
    $until(fn (): bool => Run::query()->where('server_id', $server->id)->where('status', 'running')->doesntExist(), 40);

    // The same press twice, and many at once.
    $together = function (array $pressed) use ($full, &$server): array {
        $at = microtime(true) + 4;
        $all = array_map(fn (array $one) => Illuminate\Support\Facades\Process::start(['php', __FILE__, 'press', (string) $full->id, $server->uuid, (string) $one[0], $one[1], (string) $at]), $pressed);

        return array_map(fn ($one): string => trim($one->wait()->output()), $all);
    };
    $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [$one('Once', 'once')]]);
    $once = $json('commands.0.id');
    $said = $together([[$once, 'press-one'], [$once, 'press-one']]);
    usleep(1_500_000);
    $is('the same press goes out once', [1, 200, 200], [count(array_keys($heard(), 'once')), (int) $said[0], (int) $said[1]]);
    $together([[$once, 'press-two'], [$once, 'press-six']]);
    usleep(1_500_000);
    $is('two presses go out twice', 3, count(array_keys($heard(), 'once')));
    $together(array_map(fn (int $n): array => [$long, "press-long-$n"], range(1, 8)));
    $is('five at most, also at once', 5, Run::query()->where('server_id', $server->id)->where('status', 'running')->count());
    Run::query()->where('server_id', $server->id)->where('status', 'running')->update(['status' => 'stopped', 'due_at' => null]);

    // Stopped after its number was turned, but before it was sent.
    $made = Run::query()->create(['server_id' => $server->id, 'user_id' => $full->id, 'user_name' => 'x', 'name' => 'x', 'lines' => [['run' => 'too late', 'wait' => 0], ['run' => 'too late', 'wait' => 9]], 'next' => 0, 'status' => 'running', 'due_at' => now()]);
    $armed = true;
    DB::listen(function ($query) use (&$armed, $made): void {
        if ($armed && str_contains($query->sql, 'update') && str_contains($query->sql, '`next`')) {
            $armed = false;
            Run::query()->whereKey($made->id)->update(['status' => 'stopped', 'due_at' => null]);
        }
    });
    (new ConsoleTools\Work($made->id, 0))->handle();
    usleep(1_000_000);
    $is('a stopped one sends nothing more', [false, false], [$armed, in_array('too late', $heard(), true)]);
    $is('and has no countdown', ['stopped', null], [$made->fresh()->status, $made->fresh()->due_at]);

    // Which game is it?
    $guess = function (string $name, string $startup = 'java -jar {{SERVER_JARFILE}}', array $features = []) use ($paper): array {
        $egg = $paper->replicate()->forceFill(['name' => $name, 'startup' => $startup, 'features' => $features]);
        $game = ConsoleTools\Game::of($egg);

        return [$game->id, $game->splits()];
    };
    foreach ([['Newspaper Server', null, true], ['Vanilla Terraria', null, true], ['Workforge', null, true], ['Paper', 'minecraft', true], ['Vanilla Minecraft', 'minecraft', false], ['Rust', 'rust', true], ['Trusty', null, true], ['Terraria TShock', 'tshock', true], ['Minecraft Bedrock', 'bedrock', true], ['Counter-Strike 2', 'cs2', true], ['FiveM', 'fivem', true]] as [$name, $id, $splits]) {
        $is("game of $name", [$id, $splits], $guess($name));
    }
    $is('game of Paper with its mark', ['minecraft', false], $guess('Paper', features: ['eula']));
    $is('game by its start', ['source', true], $guess('My server', './srcds_run -game tf'));

    // Several with pauses, brought by the worker of the panel.
    $count = count($heard());
    $is('run starts', [200, 2, 'running'], [$run($steps), $json('sent'), $json('run.status')]);
    $id = $json('run.id');
    $is('run ends', true, $until(fn (): bool => Run::query()->find($id)?->status !== 'running', 60));
    $is('run is done', 'done', Run::query()->find($id)?->status);
    $until(fn (): bool => count($heard()) >= $count + 4, 10);
    $is('all of it, in order', ['first', 'second', 'third', 'fourth'], array_slice($heard(), $count));
    $t = array_slice($times(), $count);
    echo 'Pauses wanted 2 and 7 s, were ', round($t[2] - $t[1], 1), ' and ', round($t[3] - $t[2], 1), " s\n";
    $is('pauses are not too short', true, $t[2] - $t[1] >= 1.8 && $t[3] - $t[2] >= 6.8);

    $run($long);
    $id = $json('run.id');
    $is('others see it', 200, $ask($sender, 'GET', '/runs'));
    $is('waiting', 'never', array_last($json('runs'))['line'] ?? null);
    $is('stopped by somebody else', 200, $ask($sender, 'POST', "/runs/$id/stop"));
    $is('who stopped it', ['stopped', 'cmdt-sender'], [Run::query()->find($id)?->status, Run::query()->find($id)?->note]);
    foreach (range(1, 5) as $_) {
        $run($long);
    }
    $is('not more than five', [409, 'busy'], [$run($long), $json('stop')]);
    Run::query()->where('server_id', $server->id)->where('status', 'running')->update(['status' => 'stopped']);

    // The right is lost while it waits.
    $ask($sender, 'POST', '', ['scope' => 'mine', 'commands' => [$one('Later', ['one', ['must not come', 8]])]]);
    $later = $json('commands.0.id');
    $run($later, [], false, $sender);
    $id = $json('run.id');
    Subuser::query()->where('user_id', $sender->id)->where('server_id', $server->id)->update(['permissions' => json_encode(['websocket.connect'])]);
    $is('held back', true, $until(fn (): bool => Run::query()->find($id)?->status === 'failed', 40));
    $is('why', 'right', Run::query()->find($id)?->note);
    $is('never came', false, in_array('must not come', $heard(), true));
    Subuser::query()->where('user_id', $sender->id)->where('server_id', $server->id)->update(['permissions' => json_encode(['websocket.connect', 'control.console'])]);

    // What the queue lost.
    Run::query()->whereKey($id)->update(['status' => 'running', 'due_at' => now()->subMinutes(6)]);
    Run::tidy();
    $is('lost ones are given up', 'late', Run::query()->find($id)?->note);

    // The setting of the owner.
    $settings->setMany(['own' => false]);
    $is('own ones off', 403, $ask($sender, 'POST', '', ['scope' => 'mine', 'commands' => [$one('No', 'list')]]));
    $is('existing ones no longer run', [403, 'own'], [$run($mine, [], false, $sender), $json('stop')]);
    $is('nor can they be changed', 403, $ask($sender, 'PUT', "/$mine", $one('Mine', 'tps')));
    $is('but deleted', 200, $ask($sender, 'DELETE', "/$mine"));
    $settings->setMany(['own' => true]);

    // From the owner, for an egg.
    $admins = fn (?User $user, string $method, string $path = '', array $data = []): int => $call($user, $method, "/api/admin/extensions/commands/eggs/{$paper->id}$path", $data);
    $is('egg: not for others', [401, 403], [$admins(null, 'GET'), $admins($full, 'GET')]);
    $is('egg: others cannot add', 403, $admins($full, 'POST', '', ['commands' => [$one('No', 'list')]]));
    $is('egg: add', 201, $admins($admin, 'POST', '', ['commands' => [$one('Egg one', 'list'), $one('Egg two', 'tps')]]));
    [$first, $second] = array_column($json('commands'), 'id');
    $is('egg: order', 200, $admins($admin, 'PUT', '/order', ['ids' => [$second, $first]]));
    $is('egg: change', 200, $admins($admin, 'PUT', "/$first", $one('Egg 1', 'list')));
    $is('egg: not another one\'s', 404, $admins($admin, 'PUT', "/$say", $one('No', 'list')));
    $ask($sender, 'GET', '');
    $is('seen on the server, in order', ['Egg two', 'Egg 1'], array_values(array_column(array_filter($json('commands'), fn ($c) => $c['scope'] === 'egg'), 'name')));
    $is('runs from the egg', 200, $run($first, [], false, $sender));
    $is('cannot be changed from a server', 403, $ask($admin, 'PUT', "/$first", $one('No', 'stop')));
    $is('cannot be deleted from a server', 403, $ask($admin, 'DELETE', "/$first"));

    // Where a semicolon begins the next command.
    $server->update(['egg_id' => $rust->id]);
    $server = $server->fresh();
    $ask($sender, 'GET', '');
    $is('other game', 'rust', $json('game'));
    $is('commands of the other egg are gone', [], array_filter($json('commands'), fn ($c) => $c['scope'] === 'egg'));
    foreach (['hi;quit', 'hi" quit "'] as $evil) {
        $is("signs $evil", [422, 'value_signs'], [$run($say, ['message' => $evil], true), $json('stop')]);
    }
    $ask($full, 'POST', '', ['scope' => 'server', 'commands' => [$one('Two in one', 'say hi; global.quit')]]);
    $is('second command counts', true, $run($json('commands.0.id')) ? $json('danger') : null);
    $server->update(['egg_id' => $paper->id]);
    $server = $server->fresh();

    // What the log of the server says.
    $log = DB::table('activity_logs')->join('activity_log_subjects', 'activity_logs.id', '=', 'activity_log_subjects.activity_log_id')->where('subject_type', $server->getMorphClass())->where('subject_id', $server->id)->pluck('event')->countBy();
    foreach (['server:commands.add', 'server:commands.change', 'server:commands.remove', 'server:commands.stop', 'server:console.command'] as $event) {
        $is("log has $event", true, ($log[$event] ?? 0) > 0);
    }
    foreach (['en', 'ar', 'de', 'fr', 'es', 'ru', 'zh-Hans'] as $language) {
        $is("log speaks $language", false, str_starts_with(trans('activity.server.commands.add', ['name' => 'x'], $language), 'activity.'));
    }

    // The owner's link buttons.
    $links = fn (?User $user, string $method, string $path = '', array $data = []): int => $call($user, $method, "/api/admin/extensions/commands/links$path", $data);
    $is('links: not for others', [401, 403], [$links(null, 'GET'), $links($full, 'GET')]);
    $is('links: others cannot add', 403, $links($full, 'POST', '', ['name' => 'No', 'url' => 'https://example.test']));
    foreach (['http://example.test', 'javascript:alert(1)', 'https://', 'https://example.test/a b', 'https://{name}.example.test', 'https://example.test@{address}', 'https://{node}/', 'https://example.test/{password}', 'https://example.test/{', 'https://exa\\mple.test', 'https://%41.test', 'HTTPS://example.test'] as $bad) {
        $is("links: refused $bad", [422, 'link_address'], [$links($admin, 'POST', '', ['name' => 'No', 'url' => $bad]), $json('stop')]);
    }
    $is('links: add', 201, $links($admin, 'POST', '', ['name' => 'Map', 'url' => 'https://map.example.test:{port}/{id}?n={name}&a={address}&on={node}#{name}']));
    $map = $json('id');
    $is('links: only one egg', 201, $links($admin, 'POST', '', ['name' => 'Rust only', 'url' => 'https://rust.example.test/', 'eggs' => [$rust->id]]));
    $only = $json('id');
    $is('links: no egg chosen', 422, $links($admin, 'POST', '', ['name' => 'No', 'url' => 'https://example.test', 'eggs' => []]));
    $is('links: an egg that is not there', 422, $links($admin, 'POST', '', ['name' => 'No', 'url' => 'https://example.test', 'eggs' => [999999]]));
    $is('links: at the host', 201, $links($admin, 'POST', '', ['name' => 'Own', 'url' => 'https://{address}:{port}/x']));
    $server = $server->fresh();
    $was = $server->name;
    $server->update(['name' => 'Console test "A&B/?#" ü']);
    $server = $server->fresh();
    $got = array_column(\ConsoleTools\Link::of($server), 'url', 'name');
    $port = $server->allocation->port;
    $at = $server->allocation->ip_alias ?: $server->allocation->ip;
    $name = 'Console%20test%20%22A%26B%2F%3F%23%22%20%C3%BC';
    $is('links: values are encoded', "https://map.example.test:$port/$server->uuidShort?n=$name&a=".rawurlencode($at).'&on='.rawurlencode($server->node->name)."#$name", $got['Map'] ?? null);
    $is('links: the address at the host', "https://$at:$port/x", $got['Own'] ?? null);
    $is('links: only for its game', false, isset($got['Rust only']));
    $server->allocation->update(['ip_alias' => 'evil.test/@']);
    $is('links: a strange alias gives no button at the host', false, in_array('Own', array_column(\ConsoleTools\Link::of($server->fresh()), 'name'), true));
    $server->allocation->update(['ip_alias' => 'cmdt-test']);
    $server->update(['name' => $was, 'egg_id' => $rust->id]);
    $is('links: seen on its game', true, in_array('Rust only', array_column(\ConsoleTools\Link::of($server->fresh()), 'name'), true));
    $server->update(['egg_id' => $paper->id]);
    $server = $server->fresh();
    $is('links: order', 200, $links($admin, 'PUT', '/order', ['ids' => [$only, $map]]));
    $is('links: change', 200, $links($admin, 'PUT', "/$only", ['name' => 'Everywhere', 'url' => 'https://all.example.test']));
    foreach (array_column((array) (($links($admin, 'GET') === 200) ? $json('links') : []), 'id') as $id) {
        $links($admin, 'DELETE', "/$id");
    }
    $is('links: all gone', [], \ConsoleTools\Link::of($server));

    // With the server go its commands.
    if (($argv[1] ?? '') !== 'keep') {
        $gone = $server->id;
        app(DeletesServers::class)->withForce()->delete($server);
        $is('nothing stays of a deleted server', [0, 0], [Command::query()->where('server_id', $gone)->count(), Run::query()->where('server_id', $gone)->count()]);
        $paper->delete();
        $is('nor of a deleted egg', 0, Command::query()->where('egg_id', $paper->id)->count());
    } else {
        Command::query()->where('server_id', $server->id)->delete();
        Command::query()->where('egg_id', $paper->id)->delete();
        echo "Kept: /server/$server->uuidShort\n";
    }
} finally {
    $settings->setMany(array_intersect_key($before, array_flip(['lines', 'side', 'own'])));
    if (($argv[1] ?? '') !== 'keep') {
        $clean();
    }
}
echo $wrong ? "$wrong of $asked wrong.\n" : "All $asked right.\n";
exit($wrong ? 1 : 0);
