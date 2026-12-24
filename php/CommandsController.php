<?php

declare(strict_types=1);

namespace ConsoleTools;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Server;

/** Reading and changing quick commands, on a server and, for administrators, on an egg. */
final class CommandsController
{
    public function index(Request $request, Server $server): JsonResponse
    {
        $can = Place::can($request, $server);
        abort_unless($can['run'], 403);
        $game = Game::of($server->egg, $server);

        return new JsonResponse([
            'game' => $game->id, 'can' => $can,
            'commands' => Place::seen($request, $server)->get()->map->told($game)->values(),
            'runs' => RunsController::now($server),
            ...self::room($server),
        ]);
    }

    /** What the page may ask before it draws the small console on another page. */
    public function small(Server $server): JsonResponse
    {
        return new JsonResponse(['small' => (bool) Allowed::limit($server, 'small', true)]);
    }

    /** @return array{most: int, used: int} how many commands the server's plan has room for (0: no limit) and how many there are */
    private static function room(Server $server): array
    {
        $most = (int) Allowed::limit($server, 'buttons', 0);

        return ['most' => $most, 'used' => $most > 0 ? Command::query()->where('server_id', $server->id)->count() : 0];
    }

    public function add(Request $request, Server $server): JsonResponse
    {
        return $this->added($request, $this->place($request, $server), $server);
    }

    public function change(Request $request, Server $server, int $command): JsonResponse
    {
        $place = $this->owning($request, $server, $command);

        return $this->changed($request, $place, $command, $server);
    }

    public function remove(Request $request, Server $server, int $command): JsonResponse
    {
        $place = Place::toRemove($request, $server, Place::seen($request, $server)->findOrFail($command)->scope);

        return $this->removed($place, $command, $server);
    }

    public function order(Request $request, Server $server): JsonResponse
    {
        return $this->ordered($request, $this->place($request, $server));
    }

    public function eggIndex(Egg $egg): JsonResponse
    {
        $place = Place::egg($egg);

        return new JsonResponse(['game' => $place->game->id, 'can' => ['run' => false, 'mine' => false, 'server' => false, 'egg' => true], 'commands' => $place->commands()->get()->map->told($place->game)->values(), 'runs' => []]);
    }

    public function eggAdd(Request $request, Egg $egg): JsonResponse
    {
        return $this->added($request, Place::egg($egg));
    }

    public function eggChange(Request $request, Egg $egg, int $command): JsonResponse
    {
        return $this->changed($request, Place::egg($egg), $command);
    }

    public function eggRemove(Egg $egg, int $command): JsonResponse
    {
        return $this->removed(Place::egg($egg), $command);
    }

    public function eggOrder(Request $request, Egg $egg): JsonResponse
    {
        return $this->ordered($request, Place::egg($egg));
    }

    /** One or many: a new one, a ready set, a file, or one that was deleted by mistake. */
    private function added(Request $request, Place $place, ?Server $server = null): JsonResponse
    {
        $asked = $request->validate(['commands' => 'required|array|list|min:1|max:100', 'commands.*' => 'array', 'at' => 'nullable|integer|between:0,100000']);
        $all = [];
        foreach ($asked['commands'] as $n => $one) {
            try {
                $all[] = Definition::of($request->input("commands.$n"));
            } catch (ValidationException $wrong) {
                if (count($asked['commands']) === 1) {
                    throw $wrong;
                }
                throw new Refused('import', 422, ['number' => $n + 1, 'name' => is_string($one['name'] ?? null) ? mb_substr($one['name'], 0, 60) : '?']);
            }
        }
        $write = fn (): array => DB::transaction(fn (): array => $place->add($all, isset($asked['at']) ? (int) $asked['at'] : null));
        // Counted and made under one lock, so that two at once cannot pass the plan's number. Commands of an egg are not counted.
        $made = $server === null ? $write() : Cache::lock("commands:add:$server->id", 20)->block(10, function () use ($server, $all, $write): array {
            ['most' => $most, 'used' => $used] = self::room($server);
            throw_if($most > 0 && $used + count($all) > $most, new Refused('planned', 409, ['most' => $most]));

            return $write();
        });
        $this->log($server, $made[0]->scope, 'add', count($made) === 1 ? $made[0]->name : (string) count($made));

        return new JsonResponse(['commands' => array_map(fn (Command $one): array => $one->told($place->game), $made)], 201);
    }

    private function changed(Request $request, Place $place, int $id, ?Server $server = null): JsonResponse
    {
        $command = $place->commands()->findOrFail($id);
        $command->update(Definition::of($request->all()));
        $this->log($server, $command->scope, 'change', $command->name);

        return new JsonResponse($command->told($place->game));
    }

    private function removed(Place $place, int $id, ?Server $server = null): JsonResponse
    {
        $command = $place->commands()->findOrFail($id);
        $command->delete();
        $this->log($server, $command->scope, 'remove', $command->name);

        return new JsonResponse(['at' => $command->position]);
    }

    private function ordered(Request $request, Place $place): JsonResponse
    {
        $asked = $request->validate(['ids' => 'required|array|list|max:200', 'ids.*' => 'integer|distinct']);
        DB::transaction(fn () => $place->order(array_map(intval(...), $asked['ids'])));

        return new JsonResponse(['ok' => true]);
    }

    private function place(Request $request, Server $server): Place
    {
        return Place::toChange($request, $server, $request->validate(['scope' => 'required|in:mine,server'])['scope']);
    }

    /** What the person does not see is not there; what belongs to the egg cannot be changed here. */
    private function owning(Request $request, Server $server, int $command): Place
    {
        return Place::toChange($request, $server, Place::seen($request, $server)->findOrFail($command)->scope);
    }

    /** Only what others see belongs in the log of the server. */
    private function log(?Server $server, string $scope, string $what, string $name): void
    {
        if ($server !== null && $scope === 'server') {
            Activity::event("server:commands.$what")->subject($server)->property('name', $name)->log();
        }
    }
}
