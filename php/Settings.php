<?php

declare(strict_types=1);

namespace ConsoleTools;

use Pterodactyl\Services\Extensions\ExtensionSettings;

/** What the owner set, with what counts as long as nothing is set. */
final class Settings
{
    private const array USUAL = ['lines' => 5000, 'side' => true, 'own' => true];

    public function get(string $key): mixed
    {
        return (new ExtensionSettings('commands'))->get($key, self::USUAL[$key]);
    }
}
