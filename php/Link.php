<?php

declare(strict_types=1);

namespace ConsoleTools;

use Illuminate\Database\Eloquent\Model;
use Pterodactyl\Models\Server;

/**
 * A button of the panel's owner that opens an https address in a new tab. Words in braces stand for values of the server; there are
 * only these five, so nothing secret can ever be put into an address.
 *
 * @property int $id
 * @property string $name
 * @property string|null $icon
 * @property string $url
 * @property list<int>|null $eggs null: every game
 * @property int $position
 */
final class Link extends Model
{
    public const array WORDS = ['name', 'id', 'address', 'port', 'node'];

    /** What may stand before the first slash: the others can hold anything a person typed. */
    private const array IN_HOST = ['id', 'address', 'port'];

    public const int MOST = 30;

    protected $table = 'commands_links';

    protected $guarded = [];

    protected $casts = ['eggs' => 'array', 'position' => 'integer'];

    /** @return array<string, mixed> */
    public function told(): array
    {
        return ['id' => $this->id, 'name' => $this->name, 'icon' => $this->icon, 'url' => $this->url, 'eggs' => $this->eggs];
    }

    /** Whether an address may be saved: https, only the five words, and no word of a person's choosing where the host stands. */
    public static function fits(string $url): bool
    {
        if (preg_match('#^https://[^\s\x00-\x1F\x7F\\\\]+$#Du', $url) !== 1 || mb_strlen($url) > 500) {
            return false;
        }
        preg_match_all('/\{([^{}]*)\}/', $url, $found);
        if (array_diff($found[1], self::WORDS) !== [] || str_contains((string) preg_replace('/\{[^{}]*\}/', '', $url), '{') || str_contains((string) preg_replace('/\{[^{}]*\}/', '', $url), '}')) {
            return false;
        }
        $host = preg_split('/[\/?#]/', substr($url, 8), 2)[0];
        preg_match_all('/\{([^{}]*)\}/', $host, $there);
        if ($host === '' || str_contains($host, '@') || str_contains($host, '%') || array_diff($there[1], self::IN_HOST) !== []) {
            return false;
        }
        $tried = strtr($host, ['{id}' => 'a1b2c3d4', '{address}' => 'host.example', '{port}' => '25565']);

        return preg_match('/^(?:\[[0-9a-fA-F:.]+\]|[\p{L}\p{N}](?:[\p{L}\p{N}.-]*[\p{L}\p{N}.])?)(?::\d{1,5})?$/Du', $tried) === 1;
    }

    /** The address for one server, or null where a value of this server cannot stand in it. */
    public function for(Server $server): ?string
    {
        $allocation = $server->allocation;
        $values = [
            'name' => (string) $server->name,
            'id' => (string) $server->uuidShort,
            'address' => (string) ($allocation === null ? '' : ($allocation->ip_alias ?: $allocation->ip)),
            'port' => (string) ($allocation?->port ?? ''),
            'node' => (string) $server->node?->name,
        ];
        preg_match_all('/\{([a-z]+)\}/', $this->url, $wanted);
        foreach ($wanted[1] as $word) {
            // "." and ".." would move within the address.
            if (in_array($values[$word] ?? '', ['', '.', '..'], true)) {
                return null;
            }
        }
        $rest = substr($this->url, 8);
        $at = strcspn($rest, '/?#');
        $host = substr($rest, 0, $at);
        $address = $values['address'];
        if (str_contains($host, '{address}')) {
            if (filter_var($address, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false) {
                $address = "[$address]";
            } elseif (preg_match('/^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9.])?$/D', $address) !== 1) {
                return null;
            }
        }
        $put = fn (string $part, array $with): string => strtr($part, array_combine(array_map(fn (string $word): string => '{'.$word.'}', self::WORDS), array_map(fn (string $word): string => $with[$word], self::WORDS)));

        return 'https://'.$put($host, [...$values, 'address' => $address]).$put(substr($rest, $at), array_map(rawurlencode(...), $values));
    }

    /** @return list<array{id: int, name: string, icon: string|null, url: string}> the buttons of this server, ready to press */
    public static function of(Server $server): array
    {
        $all = self::query()->orderBy('position')->orderBy('id')->get()->filter(fn (Link $one): bool => $one->eggs === null || in_array($server->egg_id, $one->eggs, true));
        if ($all->isEmpty()) {
            return [];
        }

        return $all->map(fn (Link $one): ?array => ($url = $one->for($server)) === null ? null : ['id' => $one->id, 'name' => $one->name, 'icon' => $one->icon, 'url' => $url])->filter()->values()->all();
    }
}
