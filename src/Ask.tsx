import { Button, Dialog, Input, Select } from '@pterodactyl/sdk';
import { useId, useState } from 'react';
import { usePeople, type Command, type Field, type Step } from './api';
import type { Feed } from './output/feed';
import { apart, useWords } from './words';
import { mark } from './mark';

const usualOf = (field: Field) => field.usual ?? (field.type === 'choice' ? (field.choices[0] ?? '') : '');

interface AskProps {
    uuid: string;
    command: Command;
    feed: Feed;
    /** What the server said would be sent, when it wants to be sure. */
    sure: { lines: Step[]; danger: boolean } | null;
    /** The value the server did not take. */
    wrong: { key: string | null; text: string } | null;
    busy: boolean;
    onSend: (values: Record<string, string>, sure: boolean) => void;
    onClose: () => void;
}

/** Asks for the values of a command, shows exactly what will be sent, and asks again when it is dangerous. */
export default function Ask({ uuid, command, feed, sure, wrong, busy, onSend, onClose }: AskProps) {
    const { t, locale } = useWords();
    const id = useId();
    const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(command.fields.map((field) => [field.key, usualOf(field)])));
    const people = usePeople(uuid, command.fields.some((field) => field.type === 'player'), feed, locale);
    const fill = (all: string, key: string) => {
        // A question can be called "constructor", so only what is its own counts.
        const field = command.fields.find((one) => one.key === key);
        if (!field || !Object.hasOwn(values, key)) return all;
        const value = values[key].trim();
        return value ? (field.secret ? `[${t('ask.hidden')}]` : value) : field.need ? all : '';
    };
    const lines = command.steps.map((step) => ({ ...step, run: step.run.replace(/\{([a-z][a-z0-9_]*)\}/g, fill).trim() }));
    const danger = command.danger || sure?.danger;
    const missing = command.fields.some((field) => field.need && !values[field.key]?.trim());

    return (
        <Dialog open onClose={onClose} title={<bdi translate='no'>{command.name}</bdi>}>
            <form
                id={`${id}-ask`}
                ref={mark}
                className='cmdt-form'
                onSubmit={(event) => {
                    event.preventDefault();
                    // What needs a yes shows that already; only a value that turned out dangerous asks once more.
                    if (!missing) onSend(values, command.ask || command.danger || sure !== null);
                }}
            >
                {command.fields.map((field, n) => {
                    const bad = wrong?.key === field.key ? wrong.text : null;
                    const about = bad ? `${id}-${field.key}-wrong` : undefined;
                    const set = (value: string) => setValues((now) => ({ ...now, [field.key]: value }));
                    return (
                        <div key={field.key} className='cmdt-field'>
                            <label htmlFor={`${id}-${field.key}`}>
                                <bdi translate='no'>{field.label}</bdi>
                                {!field.need && <span className='cmdt-optional'>{t('ask.optional')}</span>}
                            </label>
                            {field.type === 'choice' ? (
                                <Select id={`${id}-${field.key}`} value={values[field.key]} onChange={(value) => set(String(value))} options={[...(field.need ? [] : [{ value: '', label: t('ask.nothing') }]), ...field.choices.map((value) => ({ value, label: value }))]} />
                            ) : (
                                <Input
                                    id={`${id}-${field.key}`}
                                    autoFocus={n === 0}
                                    type={field.secret ? 'password' : field.type === 'number' ? 'number' : 'text'}
                                    step='any'
                                    min={field.min ?? undefined}
                                    max={field.max ?? undefined}
                                    maxLength={200}
                                    required={field.need}
                                    autoComplete={field.secret ? 'new-password' : 'off'}
                                    value={values[field.key]}
                                    aria-describedby={about}
                                    aria-invalid={!!bad}
                                    onChange={(event) => set(event.target.value)}
                                />
                            )}
                            {field.type === 'player' && people.length > 0 && (
                                <div role='group' aria-label={t('ask.online')} className='cmdt-people'>
                                    {people
                                        .filter((name) => people.includes(values[field.key]) || name.toLowerCase().includes(values[field.key].trim().toLowerCase()))
                                        .slice(0, 40)
                                        .map((name) => (
                                        <button key={name} type='button' aria-pressed={values[field.key] === name} onClick={() => set(name)}>
                                            <bdi translate='no'>{name}</bdi>
                                        </button>
                                    ))}
                                </div>
                            )}
                            {field.secret && <p className='cmdt-help'>{t('ask.secret_help')}</p>}
                            {bad && (
                                <p id={about} role='alert' className='cmdt-wrong'>
                                    {bad}
                                </p>
                            )}
                        </div>
                    );
                })}
                <div className='cmdt-will'>
                    <p>{t(lines.length > 1 ? 'ask.sends_many' : 'ask.sends')}</p>
                    <ol>
                        {((!command.fields.some((field) => field.secret) && sure?.lines) || lines).map((line, n) => (
                            <li key={n}>
                                {line.wait > 0 && <span className='cmdt-pause'>{line.wait % 60 ? t('ask.wait', { count: line.wait }) : t('ask.minutes', { count: line.wait / 60 })}</span>}
                                <code dir='ltr'>{line.run}</code>
                            </li>
                        ))}
                    </ol>
                </div>
                {danger && <p className='cmdt-danger'>{t('ask.danger')}</p>}
                {wrong && !wrong.key && (
                    <p role='alert' className='cmdt-wrong'>
                        {wrong.text}
                    </p>
                )}
            </form>
            <Dialog.Footer>
                <Button className='cmdt-word' isSecondary color='grey' onClick={onClose}>
                    {t('cancel')}
                </Button>
                <Button className='cmdt-word' type='submit' form={`${id}-ask`} color={danger ? 'red' : 'primary'} isLoading={busy} disabled={missing} aria-label={t('ask.send_name', { name: apart(command.name) })}>
                    {t(danger ? 'ask.send_sure' : 'ask.send')}
                </Button>
            </Dialog.Footer>
        </Dialog>
    );
}
