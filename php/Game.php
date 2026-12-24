<?php

declare(strict_types=1);

namespace ConsoleTools;

use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Server;

/** Which game an egg runs, and which of its commands ask first. The words come from data/games. */
final readonly class Game
{
    /** Whole words only: a newspaper is no Paper. In this order: the first that fits counts. */
    private const array SIGNS = [
        'palworld' => '/\b(?:palworld|palserver)/i',
        'ark' => '/\bark\b|\b(?:shootergameserver|arkascended)/i',
        'rust' => '/\brustdedicated\b|\brust\b/i',
        // Before the other Source games: Counter-Strike 2 has no banid.
        'cs2' => '/\bcs2\b|\bcounter-?strike ?2\b/i',
        'fivem' => '/\b(?:fivem|redm|fxserver|citizenfx)\b/i',
        'source' => '/\bsrcds(?:_|\b)|\bcounter-?strike\b|\bgarry.?s ?mod\b|\bteam fortress\b|\bleft 4 dead\b|\bgsl_token\b|\bsource engine\b/i',
        'minecraft' => '/\bminecraft\b|\b(?:paper(?:mc)?|purpur|folia|spigot|bukkit|craftbukkit|fabric|forge|neoforge|quilt|sponge)\b|\beula\b/i',
    ];

    /** @param bool $certain whether more than a name says so */
    private function __construct(public ?string $id, private bool $certain = false) {}

    public static function of(?Egg $egg, ?Server $server = null): self
    {
        if ($egg === null) {
            return new self(null);
        }
        $name = (string) $egg->name;
        // These take other commands than the games their names or files may sound like.
        if (preg_match('/\b(?:bedrock|pocketmine|nukkit|terraria|tshock)\b/i', $name) === 1) {
            return new self(match (true) {
                preg_match('/\btshock\b/i', $name) === 1 => 'tshock',
                preg_match('/\bbedrock\b/i', $name) === 1 && preg_match('/\b(?:java|geyser|paper|purpur|spigot|velocity|waterfall|pocketmine|nukkit)\b/i', $name) === 0 => 'bedrock',
                default => null,
            });
        }
        $features = array_map(strval(...), (array) ($egg->inherit_features ?? []));
        $starts = implode(' ', [json_encode($egg->startup), $server?->startup, $server?->image]);
        $signs = implode(' ', [$egg->name, $starts, ...$features]);
        $id = array_find_key(self::SIGNS, fn (string $sign): bool => preg_match($sign, $signs) === 1);

        // The panel's own mark for Minecraft, or its name together with Java. A name such as "Paper" alone is only a guess.
        return new self($id, in_array('eula', $features, true) || (preg_match('/\bjava\b/i', $starts) === 1 && preg_match('/\bminecraft\b/i', $signs) === 1));
    }

    /** In Minecraft a semicolon is a letter like any other; elsewhere it begins the next command. When in doubt, it does. */
    public function splits(): bool
    {
        return $this->id !== 'minecraft' || ! $this->certain;
    }

    /** Could this game read a second command out of a value? */
    public function parts(string $value): bool
    {
        if (! $this->splits()) {
            return false;
        }

        // A game nobody knows may hand its lines to a shell.
        return strpbrk($value, ';"') !== false || ($this->id === null || $this->id === 'minecraft') && preg_match('/[|`]|&&|\$\(/', $value) === 1;
    }

    public function dangerous(string $line): bool
    {
        // Every kind of space and what nobody sees: a game may read past it.
        $line = (string) (preg_replace(['/\p{Cf}+/u', '/[\p{Z}\s]+/u'], ['', ' '], $line) ?? $line);
        $parts = $this->splits() ? explode(';', $line) : [$line];
        if ($this->id === 'minecraft' && preg_match('/^\W*(?:minecraft:)?execute\b.*?\srun\s+(.+)$/is', $line, $inner)) {
            return $this->dangerous($inner[1]);
        }
        // always.json: asked before in every game, also an unknown one.
        $words = [...self::read('always'), ...$this->danger()];
        foreach ($parts as $part) {
            // "/minecraft:stop", "global.quit" and "STOP" are the same as "stop".
            $part = mb_strtolower((string) preg_replace(['/^[\s\/"]+/', '/^(?:[a-z0-9_-]+:|global\.)/i', '/["\s]+/'], ['', '', ' '], $part));
            foreach ($words as $word) {
                if ($part === $word || str_starts_with($part, "$word ")) {
                    return true;
                }
            }
        }

        return false;
    }

    /** @return list<string> */
    private function danger(): array
    {
        return $this->id === null ? [] : self::read("games/$this->id")['danger'];
    }

    /** @return array<array-key, mixed> */
    private static function read(string $name): array
    {
        static $read = [];

        return $read[$name] ??= json_decode((string) file_get_contents(dirname(__DIR__)."/data/$name.json"), true, flags: JSON_THROW_ON_ERROR);
    }
}
