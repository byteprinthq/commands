<?php

declare(strict_types=1);

namespace ConsoleTools;

use Illuminate\Database\Eloquent\Model;

/**
 * A quick command: of one person on one server, of everybody on a server, or of an egg.
 *
 * @property int $id
 * @property string $scope mine, server or egg
 * @property int|null $server_id
 * @property int|null $user_id
 * @property int|null $egg_id
 * @property string $name
 * @property string|null $icon
 * @property string $tone
 * @property string|null $section
 * @property bool $ask
 * @property list<array{run: string, wait: int}> $steps
 * @property list<array{key: string, label: string, type: string, secret?: bool, need: bool, usual: string|null, min: int|float|null, max: int|float|null, choices: list<string>}> $fields
 * @property int $position
 */
final class Command extends Model
{
    /** Stands for the answer to a secret question wherever it is written down. */
    public const string HIDDEN = '[hidden]';

    protected $table = 'commands_buttons';

    protected $guarded = [];

    protected $casts = ['steps' => 'array', 'fields' => 'array', 'ask' => 'boolean', 'position' => 'integer', 'server_id' => 'integer', 'user_id' => 'integer', 'egg_id' => 'integer'];

    /** @return array<string, mixed> */
    public function told(Game $game): array
    {
        return [...$this->only(['id', 'scope', 'name', 'icon', 'tone', 'section', 'ask', 'steps', 'fields']),
            'danger' => array_any($this->steps, fn (array $step): bool => $game->dangerous($step['run']))];
    }

    /**
     * The commands with the values in them. A value never becomes a second command.
     *
     * @param  array<array-key, mixed>  $values
     * @return list<array{run: string, shown: string, wait: int}> `shown` is what others, the log and the table get: without secrets
     */
    public function lines(array $values, Game $game): array
    {
        $put = $shown = [];
        foreach ($this->fields as $field) {
            $value = $values[$field['key']] ?? '';
            if (! is_scalar($value)) {
                throw self::wrong($field, 'text');
            }
            // Looked at before the ends are cut off, so that no line end slips away unseen.
            if (Definition::breaks((string) $value)) {
                throw self::wrong($field, 'text');
            }
            $place = '{'.$field['key'].'}';
            $put[$place] = self::value($field, trim((string) $value), $game);
            $shown[$place] = ($field['secret'] ?? false) && $put[$place] !== '' ? self::HIDDEN : $put[$place];
        }

        return array_map(function (array $step) use ($put, $shown): array {
            // All at once: a value that looks like the place of another value stays as it is.
            $run = trim(strtr($step['run'], $put));
            if ($run === '' || Definition::breaks($run) || mb_strlen($run) > 2 * Definition::LENGTH) {
                throw new Refused('line', 422);
            }

            return ['run' => $run, 'shown' => trim(strtr($step['run'], $shown)), 'wait' => $step['wait']];
        }, $this->steps);
    }

    /** @param array{key: string, label: string, type: string, need: bool, min: int|float|null, max: int|float|null, choices: list<string>} $field */
    private static function value(array $field, string $value, Game $game): string
    {
        if ($value === '') {
            return $field['need'] ? throw self::wrong($field, 'empty') : '';
        }
        if (! mb_check_encoding($value, 'UTF-8') || mb_strlen($value) > 200 || Definition::breaks($value)) {
            throw self::wrong($field, 'text');
        }
        if ($field['type'] === 'number') {
            if (preg_match('/^-?\d{1,10}(\.\d{1,6})?$/D', $value) !== 1) {
                throw self::wrong($field, 'number');
            }
            if (($field['min'] !== null && $value < $field['min']) || ($field['max'] !== null && $value > $field['max'])) {
                throw self::wrong($field, 'range');
            }

            return $value;
        }
        if ($field['type'] === 'choice') {
            return in_array($value, $field['choices'], true) ? $value : throw self::wrong($field, 'choice');
        }
        // Behind a semicolon, or behind the end of a text in quotes, these games would read another command.
        if ($game->parts($value)) {
            throw self::wrong($field, 'signs');
        }
        if ($field['type'] === 'player' && $game->id === 'minecraft' && preg_match('/^[\w.*-]{1,40}$/uD', $value) !== 1) {
            throw self::wrong($field, 'player');
        }

        return $value;
    }

    /** @param array{key: string, label: string} $field */
    private static function wrong(array $field, string $why): Refused
    {
        return new Refused("value_$why", 422, ['key' => $field['key'], 'name' => $field['label']]);
    }
}
