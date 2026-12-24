<?php

declare(strict_types=1);

namespace ConsoleTools;

use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;

/** Pressing a quick command, and what is still on its way. */
final class RunsController
{
    /** At the same time on one server. */
    private const int MOST = 5;

    public function start(Request $request, Server $server, int $command): JsonResponse
    {
        abort_unless($request->user()->can('control.console', $server), 403);
        $asked = $request->validate(['values' => 'nullable|array|max:8', 'sure' => 'nullable|boolean', 'press' => 'nullable|string|between:8,64']);
        $found = Place::seen($request, $server)->findOrFail($command);
        throw_if($found->scope === 'mine' && ! (new Settings)->get('own'), new Refused('own', 403));
        $game = Game::of($server->egg, $server);
        // As the page sent them: the panel cuts the ends off before anybody could see a line end there.
        $values = json_decode($request->getContent(), true)['values'] ?? null;
        $lines = $found->lines(is_array($values) ? $values : $asked['values'] ?? [], $game);
        // Counted with the values in it: a harmless button can become a dangerous one by what is typed into it.
        $danger = array_any($lines, fn (array $line): bool => $game->dangerous($line['run']));
        if (($danger || $found->ask) && ! ($asked['sure'] ?? false)) {
            return new JsonResponse(['ask' => self::shown($lines), 'danger' => $danger]);
        }
        $press = isset($asked['press']) ? "commands:press:$server->id:{$request->user()->id}:".hash('xxh128', $asked['press']) : null;
        // One after the other on a server: so nobody gets past the limit, and the same press never goes out twice.
        try {
            return Cache::lock("commands:start:$server->id", 45)->block(15, fn (): JsonResponse => $this->sent($request->user(), $server, $found, $lines, $press));
        } catch (LockTimeoutException) {
            throw new Refused('again');
        }
    }

    /** @param list<array{run: string, shown: string, wait: int}> $lines */
    private function sent(User $user, Server $server, Command $found, array $lines, ?string $press): JsonResponse
    {
        if ($press !== null && ($before = Cache::get($press)) !== null) {
            return is_array($before) ? new JsonResponse($before) : throw new Refused('twice');
        }
        $later = array_find_key($lines, fn (array $line): bool => $line['wait'] > 0);
        if ($later !== null) {
            throw_if(config('queue.default') === 'sync', new Refused('queue'));
            throw_if(Run::query()->where('server_id', $server->id)->where('status', 'running')->count() >= self::MOST, new Refused('busy'));
        }
        $press !== null && Cache::put($press, 'begun', 600);
        foreach (array_slice($lines, 0, $later) as $n => $line) {
            // Some start scripts take what arrives together for one command.
            $n > 0 && usleep(200_000);
            Run::send($server, $user, $line['run'], $line['shown']);
        }
        $answer = ['sent' => $later ?? count($lines)];
        if ($later !== null) {
            // A secret never stands behind a pause (Definition), so what is kept here is also what is sent.
            $run = Run::query()->create(['server_id' => $server->id, 'user_id' => $user->id, 'user_name' => $user->username, 'name' => $found->name, 'lines' => self::shown($lines), 'next' => $later, 'status' => 'running', 'due_at' => Run::due($lines[$later]['wait'])]);
            Work::later($run->id, $later, $lines[$later]['wait']);
            $answer['run'] = $run->told();
        }
        $press !== null && Cache::put($press, $answer, 600);

        return new JsonResponse($answer);
    }

    /**
     * @param  list<array{run: string, shown: string, wait: int}>  $lines
     * @return list<array{run: string, wait: int}>
     */
    private static function shown(array $lines): array
    {
        return array_map(fn (array $line): array => ['run' => $line['shown'], 'wait' => $line['wait']], $lines);
    }

    public function index(Request $request, Server $server): JsonResponse
    {
        abort_unless($request->user()->can('control.console', $server), 403);

        return new JsonResponse(['runs' => self::now($server)]);
    }

    /** Whoever may send commands may also hold back those that wait. */
    public function stop(Request $request, Server $server, int $run): JsonResponse
    {
        abort_unless($request->user()->can('control.console', $server), 403);
        $found = Run::query()->where('server_id', $server->id)->findOrFail($run);
        // Not while a command goes out: afterwards it is certain that none comes any more.
        $stopped = Run::alone($found->id, fn (): int => Run::query()->whereKey($found->id)->where('status', 'running')->update(['status' => 'stopped', 'due_at' => null, 'note' => $request->user()->username]));
        if ($stopped > 0) {
            Activity::event('server:commands.stop')->subject($server)->property('name', $found->name)->log();
        }

        return new JsonResponse(['runs' => self::now($server)]);
    }

    /** The two below answer for servers the extension Plans closed too. */
    public function waiting(Request $request, string $uuid): JsonResponse
    {
        return $this->index($request, $this->reached($uuid));
    }

    public function halt(Request $request, string $uuid, int $run): JsonResponse
    {
        return $this->stop($request, $this->reached($uuid), $run);
    }

    private function reached(string $uuid): Server
    {
        return Server::query()->where('uuid', $uuid)->firstOrFail();
    }

    /** @return list<array<string, mixed>> on their way, and what ended in the last seconds so that the page can say how */
    public static function now(Server $server): array
    {
        return Run::query()->where('server_id', $server->id)->where(fn ($any) => $any->where('status', 'running')->orWhere('updated_at', '>', now()->subSeconds(20)))->orderBy('id')->get()->map->told()->values()->all();
    }
}
