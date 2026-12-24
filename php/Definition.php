<?php

declare(strict_types=1);

namespace ConsoleTools;

use Closure;
use Illuminate\Support\Facades\Validator;

/** What a quick command may look like. Everything that is saved or imported goes through here. */
final class Definition
{
    public const int STEPS = 20;

    public const int LENGTH = 1000;

    public const array TYPES = ['text', 'number', 'choice', 'player'];

    public const array TONES = ['plain', 'accent', 'good', 'warn', 'bad'];

    /**
     * @param  array<array-key, mixed>  $in
     * @return array{name: string, icon: string|null, tone: string, section: string|null, ask: bool, steps: list<array{run: string, wait: int}>, fields: list<array<string, mixed>>}
     */
    public static function of(array $in): array
    {
        $line = self::oneLine(...);
        $data = Validator::make($in, [
            'name' => ['required', 'string', 'max:60', $line],
            'icon' => ['nullable', 'string', 'regex:/^[a-z0-9-]{1,50}$/D'],
            'tone' => ['nullable', 'in:'.implode(',', self::TONES)],
            'section' => ['nullable', 'string', 'max:40', $line],
            'ask' => ['nullable', 'boolean'],
            'steps' => ['required', 'array', 'list', 'min:1', 'max:'.self::STEPS],
            'steps.*' => ['array'],
            'steps.*.run' => ['required', 'string', 'max:'.self::LENGTH, $line],
            'steps.*.wait' => ['nullable', 'integer', 'between:0,3600'],
            'fields' => ['nullable', 'array', 'list', 'max:8'],
            'fields.*' => ['array'],
            'fields.*.key' => ['required', 'string', 'distinct', 'regex:/^[a-z][a-z0-9_]{0,23}$/D'],
            'fields.*.label' => ['required', 'string', 'max:60', $line],
            'fields.*.type' => ['required', 'in:'.implode(',', self::TYPES)],
            'fields.*.secret' => ['nullable', 'boolean'],
            'fields.*.need' => ['nullable', 'boolean'],
            'fields.*.usual' => ['nullable', 'string', 'max:200', $line],
            'fields.*.min' => ['nullable', 'numeric', 'between:-1000000000,1000000000'],
            'fields.*.max' => ['nullable', 'numeric', 'between:-1000000000,1000000000'],
            'fields.*.choices' => ['nullable', 'array', 'list', 'max:50'],
            'fields.*.choices.*' => ['required', 'string', 'distinct', 'max:100', $line],
        ])->after(function (\Illuminate\Validation\Validator $all) use ($in): void {
            foreach (is_array($in['fields'] ?? null) ? $in['fields'] : [] as $n => $field) {
                if (is_array($field) && ($field['type'] ?? null) === 'choice' && empty($field['choices'])) {
                    $all->errors()->add("fields.$n.choices", 'A choice needs something to choose from.');
                }
                if (is_array($field) && ($field['secret'] ?? false) && is_string($field['key'] ?? null) && self::waits($in['steps'] ?? null, $field['key'])) {
                    $all->errors()->add("fields.$n.secret", 'A secret is never stored, so it cannot stand in a command after a pause.');
                }
            }
        })->validate();

        $steps = array_map(fn (array $step, int $n): array => ['run' => trim($step['run']), 'wait' => $n === 0 ? 0 : (int) ($step['wait'] ?? 0)], $data['steps'], array_keys($data['steps']));
        $text = implode("\n", array_column($steps, 'run'));
        $fields = [];
        foreach ($data['fields'] ?? [] as $field) {
            // A question whose answer goes nowhere is not asked.
            if (! str_contains($text, '{'.$field['key'].'}')) {
                continue;
            }
            $number = $field['type'] === 'number';
            $secret = $field['type'] === 'text' && ($field['secret'] ?? false);
            $fields[] = ['key' => $field['key'], 'label' => trim($field['label']), 'type' => $field['type'], 'need' => (bool) ($field['need'] ?? true), 'secret' => $secret, 'usual' => $secret ? null : ($field['usual'] ?? null),
                'min' => $number && isset($field['min']) ? $field['min'] + 0 : null, 'max' => $number && isset($field['max']) ? $field['max'] + 0 : null, 'choices' => $field['type'] === 'choice' ? $field['choices'] : []];
        }

        return ['name' => trim($data['name']), 'icon' => $data['icon'] ?? null, 'tone' => $data['tone'] ?? 'plain', 'section' => trim($data['section'] ?? '') ?: null, 'ask' => (bool) ($data['ask'] ?? false), 'steps' => $steps, 'fields' => $fields];
    }

    /** Is this place in a command that has to be kept until a pause is over? */
    private static function waits(mixed $steps, string $key): bool
    {
        $later = false;
        foreach (is_array($steps) ? array_values($steps) : [] as $n => $step) {
            $later = $later || ($n > 0 && (int) (is_scalar($step['wait'] ?? null) ? $step['wait'] : 0) > 0);
            if ($later && is_string($step['run'] ?? null) && str_contains($step['run'], '{'.$key.'}')) {
                return true;
            }
        }

        return false;
    }

    /** True for everything a console could take for the end of a line or a sign to itself. */
    public static function breaks(string $text): bool
    {
        return preg_match('/[\p{Cc}\x{2028}\x{2029}]/u', $text) !== 0;
    }

    private static function oneLine(string $name, mixed $value, Closure $fail): void
    {
        if (is_string($value) && self::breaks($value)) {
            $fail('This has to be one line.');
        }
    }
}
