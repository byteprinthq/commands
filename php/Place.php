<?php

declare(strict_types=1);

namespace ConsoleTools;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Server;

/** Whose commands: mine, those of everybody on a server, or those of an egg. Knows who may change them. */
final readonly class Place
{
    private const int MOST = 200;

    /** @param array<string, int|string|null> $keys */
    private function __construct(private array $keys, public Game $game) {}

    public static function egg(Egg $egg): self
    {
        return new self(['scope' => 'egg', 'egg_id' => $egg->id, 'server_id' => null, 'user_id' => null], Game::of($egg));
    }

    /** Commands of the egg are never changed from a server. */
    public static function toChange(Request $request, Server $server, string $scope): self
    {
        $can = self::can($request, $server);
        abort_unless($can[$scope] ?? false, 403);

        return new self(['scope' => $scope, 'server_id' => $server->id, 'user_id' => $scope === 'mine' ? $request->user()->id : null, 'egg_id' => null], Game::of($server->egg, $server));
    }

    /** One's own can always be deleted, also when the owner no longer allows new ones. */
    public static function toRemove(Request $request, Server $server, string $scope): self
    {
        if ($scope !== 'mine') {
            return self::toChange($request, $server, $scope);
        }
        abort_unless($request->user()->can('control.console', $server), 403);

        return new self(['scope' => 'mine', 'server_id' => $server->id, 'user_id' => $request->user()->id, 'egg_id' => null], Game::of($server->egg, $server));
    }

    /** @return array{run: bool, mine: bool, server: bool} */
    public static function can(Request $request, Server $server): array
    {
        $user = $request->user();
        $run = $user->can('control.console', $server);

        return ['run' => $run, 'mine' => $run && (bool) (new Settings)->get('own'), 'server' => $run && $user->can('ext.commands.shared', $server)];
    }

    /** @return Builder<Command> all that a person sees on a server */
    public static function seen(Request $request, Server $server): Builder
    {
        return Command::query()->where(fn (Builder $any) => $any
            ->where(fn (Builder $one) => $one->where('scope', 'mine')->where('server_id', $server->id)->where('user_id', $request->user()->id))
            ->orWhere(fn (Builder $one) => $one->where('scope', 'server')->where('server_id', $server->id))
            ->orWhere(fn (Builder $one) => $one->where('scope', 'egg')->where('egg_id', $server->egg_id))
        )->orderBy('position')->orderBy('id');
    }

    /** @return Builder<Command> */
    public function commands(): Builder
    {
        return Command::query()->where($this->keys)->orderBy('position')->orderBy('id');
    }

    /**
     * @param  list<array<string, mixed>>  $all
     * @return list<Command>
     */
    public function add(array $all, ?int $at = null): array
    {
        $there = $this->commands()->count();
        throw_if($there + count($all) > self::MOST, new Refused('full', 409, ['most' => self::MOST]));
        $last = (int) $this->commands()->max('position');
        if ($at !== null) {
            $this->commands()->where('position', '>=', $at)->increment('position', count($all));
            $last = $at - 1;
        }

        return array_map(fn (array $one, int $n): Command => Command::query()->create([...$one, ...$this->keys, 'position' => $last + 1 + $n]), $all, array_keys($all));
    }

    /** @param list<int> $ids */
    public function order(array $ids): void
    {
        $there = $this->commands()->pluck('id')->all();
        // What somebody else added meanwhile stays behind the others.
        foreach ([...array_intersect($ids, $there), ...array_diff($there, $ids)] as $n => $id) {
            Command::query()->whereKey($id)->update(['position' => $n + 1]);
        }
    }
}
