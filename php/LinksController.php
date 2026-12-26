<?php

declare(strict_types=1);

namespace ConsoleTools;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Pterodactyl\Models\Egg;

/** The owner's link buttons. Only administrators reach these routes. */
final class LinksController
{
    public function index(): JsonResponse
    {
        return new JsonResponse([
            'links' => $this->all(),
            'eggs' => Egg::query()->orderBy('name')->get(['id', 'name'])->map(fn (Egg $egg): array => ['id' => $egg->id, 'name' => $egg->name])->values(),
        ]);
    }

    public function add(Request $request): JsonResponse
    {
        $one = $this->asked($request);
        // Counted and made under one lock.
        $made = Cache::lock('commands:links', 20)->block(10, function () use ($one): Link {
            throw_if(Link::query()->count() >= Link::MOST, new Refused('links_full', 409, ['most' => Link::MOST]));

            return Link::query()->create([...$one, 'position' => (int) Link::query()->max('position') + 1]);
        });

        return new JsonResponse($made->told(), 201);
    }

    public function change(Request $request, int $link): JsonResponse
    {
        $found = Link::query()->findOrFail($link);
        $found->update($this->asked($request));

        return new JsonResponse($found->told());
    }

    public function remove(int $link): JsonResponse
    {
        Link::query()->findOrFail($link)->delete();

        return new JsonResponse(['links' => $this->all()]);
    }

    public function order(Request $request): JsonResponse
    {
        $ids = array_map(intval(...), $request->validate(['ids' => 'required|array|list|max:'.Link::MOST, 'ids.*' => 'integer|distinct'])['ids']);
        DB::transaction(function () use ($ids): void {
            foreach ($ids as $n => $id) {
                Link::query()->whereKey($id)->update(['position' => $n + 1]);
            }
        });

        return new JsonResponse(['links' => $this->all()]);
    }

    /** @return list<array<string, mixed>> */
    private function all(): array
    {
        return Link::query()->orderBy('position')->orderBy('id')->get()->map->told()->values()->all();
    }

    /** @return array{name: string, icon: string|null, url: string, eggs: list<int>|null} */
    private function asked(Request $request): array
    {
        $asked = $request->validate([
            'name' => ['required', 'string', 'max:60', 'not_regex:/[\x00-\x1F\x7F]/'],
            'icon' => ['nullable', 'string', 'regex:/^[a-z0-9-]{1,50}$/D'],
            'url' => ['required', 'string', 'max:500', function (string $attribute, mixed $value, Closure $fail): void {
                if (! Link::fits((string) $value)) {
                    throw new Refused('link_address', 422);
                }
            }],
            'eggs' => ['nullable', 'array', 'list', 'min:1', 'max:500'],
            'eggs.*' => ['integer', 'distinct', 'exists:eggs,id'],
        ]);

        return ['name' => $asked['name'], 'icon' => $asked['icon'] ?? null, 'url' => $asked['url'], 'eggs' => isset($asked['eggs']) ? array_values(array_map(intval(...), $asked['eggs'])) : null];
    }
}
