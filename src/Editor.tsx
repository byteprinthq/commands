import { Button, cn, Dialog, Input, NamedIcon, Select, Switch } from '@pterodactyl/sdk';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { FIELD_TYPES, TONES, type Definition, type Field, type FieldType, type Scope, type Step } from './api';
import IconPicker from './IconPicker';
import Plain from './output/Plain';
import { asQuestion, useGameWords, useWords } from './words';
import { mark } from './mark';

export const EMPTY: Definition = { name: '', icon: null, tone: 'plain', section: null, ask: false, steps: [{ run: '', wait: 0 }], fields: [] };
const STEPS = 20;
const guesses: Record<string, FieldType> = { player: 'player', target: 'player', seconds: 'number', minutes: 'number', count: 'number', amount: 'number', number: 'number', hour: 'number' };

/** The places in braces of all commands, in the order they come. */
const placesIn = (steps: readonly Step[]) => [...new Set(steps.flatMap((step) => [...step.run.matchAll(/\{([a-z][a-z0-9_]{0,23})\}/g)].map((found) => found[1])))].slice(0, 8);

interface EditorProps {
    start: Definition;
    scope: Scope;
    scopes: readonly Scope[];
    fresh: boolean;
    sections: readonly string[];
    busy: boolean;
    wrong: string | null;
    onSave: (what: Definition, scope: Scope) => void;
    onClose: () => void;
}

/** A quick command: what it is called, how it looks, what it sends. Words in braces become questions by themselves. */
export default function Editor({ start, scope: first, scopes, fresh, sections, busy, wrong, onSave, onClose }: EditorProps) {
    const { t } = useWords();
    const { t: say, locale } = useGameWords();
    const id = useId();
    const [draft, setDraft] = useState(start);
    const [scope, setScope] = useState(first);
    const [icons, setIcons] = useState(false);
    const [known, setKnown] = useState<Record<string, Field>>(() => Object.fromEntries(start.fields.map((field) => [field.key, field])));
    const change = (part: Partial<Definition>) => setDraft((now) => ({ ...now, ...part }));
    const places = useMemo(() => placesIn(draft.steps), [draft.steps]);
    const fieldOf = (key: string): Field => {
        const word = say(`v.${key}`);
        if (Object.hasOwn(known, key)) return known[key];
        return { key, label: asQuestion(word || key.replaceAll('_', ' '), locale), type: Object.hasOwn(guesses, key) ? guesses[key] : 'text', need: true, usual: null, min: null, max: null, choices: [] };
    };
    const setField = (key: string, part: Partial<Field>) => setKnown((now) => ({ ...now, [key]: { ...fieldOf(key), ...part } }));
    const setStep = (n: number, part: Partial<Step>) => change({ steps: draft.steps.map((step, at) => (at === n ? { ...step, ...part } : step)) });
    const moveStep = (n: number, by: number) => {
        const steps = [...draft.steps];
        steps.splice(n + by, 0, ...steps.splice(n, 1));
        change({ steps: steps.map((step, at) => (at === 0 ? { ...step, wait: 0 } : step)) });
    };
    /** A secret is never stored, so it cannot wait for a pause to end. */
    const waits = (key: string) => draft.steps.some((step, n) => step.run.includes(`{${key}}`) && draft.steps.slice(1, n + 1).some((one) => one.wait > 0));
    const late = places.find((key) => fieldOf(key).secret && waits(key));
    const ready = !late && draft.name.trim() !== '' && draft.steps.every((step) => step.run.trim()) && places.every((key) => fieldOf(key).label.trim() && (fieldOf(key).type !== 'choice' || fieldOf(key).choices.length > 0));

    return (
        <Dialog open preventExternalClose onClose={onClose} title={t(fresh ? 'edit.new' : 'edit.title')}>
            <form
                id={`${id}-edit`}
                ref={mark}
                className='cmdt-form'
                onSubmit={(event) => {
                    event.preventDefault();
                    if (ready) onSave({ ...draft, section: draft.section?.trim() || null, fields: places.map(fieldOf) }, scope);
                }}
            >
                {scopes.length > 1 && (
                    <fieldset className='cmdt-field'>
                        <legend>{t('edit.for')}</legend>
                        <div className='cmdt-choices'>
                            {scopes.map((one) => (
                                <label key={one}>
                                    <input type='radio' name={`${id}-scope`} checked={scope === one} onChange={() => setScope(one)} />
                                    {t(`scope.${one}`)}
                                </label>
                            ))}
                        </div>
                    </fieldset>
                )}
                <div className='cmdt-field'>
                    <label htmlFor={`${id}-name`}>{t('edit.name')}</label>
                    <Input id={`${id}-name`} autoFocus value={draft.name} maxLength={60} onChange={(event) => change({ name: event.target.value })} />
                </div>

                <fieldset className='cmdt-field'>
                    <legend>{t(draft.steps.length > 1 ? 'edit.commands' : 'edit.command')}</legend>
                    <p className='cmdt-help'>{t('edit.command_help', { example: '{player}' })}</p>
                    <ol className='cmdt-steps'>
                        {draft.steps.map((step, n) => (
                            <li key={n}>
                                {n > 0 && (
                                    <label className='cmdt-wait'>
                                        {t('edit.wait')}
                                        <Input type='number' min={0} max={3600} value={step.wait} onChange={(event) => setStep(n, { wait: Math.min(3600, Math.max(0, Math.round(event.target.valueAsNumber || 0))) })} />
                                        {t('edit.seconds')}
                                    </label>
                                )}
                                <div className='cmdt-step'>
                                    <Input dir='ltr' className='cmdt-code' aria-label={t('edit.command_n', { at: n + 1 })} value={step.run} maxLength={1000} spellCheck={false} autoCapitalize='none' autoComplete='off' placeholder={n === 0 ? 'say {message}' : undefined} onChange={(event) => setStep(n, { run: event.target.value })} />
                                    {draft.steps.length > 1 && (
                                        <span>
                                            <Plain label={t('edit.earlier')} disabled={n === 0} onClick={() => moveStep(n, -1)}>
                                                <ArrowUp aria-hidden />
                                            </Plain>
                                            <Plain label={t('edit.later')} disabled={n === draft.steps.length - 1} onClick={() => moveStep(n, 1)}>
                                                <ArrowDown aria-hidden />
                                            </Plain>
                                            <Plain label={t('edit.remove_command')} onClick={() => change({ steps: draft.steps.filter((_, at) => at !== n).map((one, at) => (at === 0 ? { ...one, wait: 0 } : one)) })}>
                                                <Trash2 aria-hidden />
                                            </Plain>
                                        </span>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ol>
                    {draft.steps.length < STEPS && (
                        <button type='button' className='cmdt-link' onClick={() => change({ steps: [...draft.steps, { run: '', wait: 5 }] })}>
                            <Plus aria-hidden />
                            {t('edit.more')}
                        </button>
                    )}
                </fieldset>

                {places.length > 0 && (
                    <fieldset className='cmdt-field'>
                        <legend>{t('edit.asks')}</legend>
                        <ul className='cmdt-fields'>
                            {places.map((key) => {
                                const field = fieldOf(key);
                                return (
                                    <li key={key}>
                                        <code dir='ltr'>{`{${key}}`}</code>
                                        <div className='cmdt-two'>
                                            <label>
                                                {t('edit.label')}
                                                <Input value={field.label} maxLength={60} onChange={(event) => setField(key, { label: event.target.value })} />
                                            </label>
                                            <div className='cmdt-labelled'>
                                                <label htmlFor={`${id}-${key}-type`}>{t('edit.type')}</label>
                                                <Select id={`${id}-${key}-type`} value={field.type} onChange={(type) => setField(key, { type: type as FieldType, usual: null, secret: false })} options={FIELD_TYPES.map((type) => ({ value: type, label: t(`type_of.${type}`) }))} />
                                            </div>
                                            {field.type === 'number' && (
                                                <>
                                                    <label>
                                                        {t('edit.min')}
                                                        <Input type='number' step='any' value={field.min ?? ''} onChange={(event) => setField(key, { min: event.target.value === '' ? null : Number(event.target.value) })} />
                                                    </label>
                                                    <label>
                                                        {t('edit.max')}
                                                        <Input type='number' step='any' value={field.max ?? ''} onChange={(event) => setField(key, { max: event.target.value === '' ? null : Number(event.target.value) })} />
                                                    </label>
                                                </>
                                            )}
                                            {field.type === 'choice' ? (
                                                <label className='cmdt-wide'>
                                                    {t('edit.choices')}
                                                    <Choices value={field.choices} onChange={(choices) => setField(key, { choices })} />
                                                </label>
                                            ) : field.secret ? null : (
                                                <label className='cmdt-wide'>
                                                    {t('edit.usual')}
                                                    <Input value={field.usual ?? ''} maxLength={200} onChange={(event) => setField(key, { usual: event.target.value || null })} />
                                                </label>
                                            )}
                                        </div>
                                        <Switch label={t('edit.need')} checked={field.need} onChange={(need) => setField(key, { need })} controlPosition='end' />
                                        {field.type === 'text' && <Switch label={t('edit.secret')} description={t('edit.secret_help')} checked={field.secret ?? false} onChange={(secret) => setField(key, { secret, usual: null })} controlPosition='end' />}
                                        {key === late && (
                                            <p role='alert' className='cmdt-wrong'>
                                                {t('edit.secret_late')}
                                            </p>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </fieldset>
                )}

                <fieldset className='cmdt-field'>
                    <legend>{t('edit.look')}</legend>
                    <div className='cmdt-looks'>
                        <span className='cmdt-button' data-tone={draft.tone}>
                            {draft.icon && <NamedIcon name={draft.icon} aria-hidden />}
                            <bdi translate='no'>{draft.name || t('edit.name')}</bdi>
                        </span>
                        <button type='button' className='cmdt-link' aria-expanded={icons} onClick={() => setIcons(!icons)}>
                            {t(icons ? 'edit.icon_done' : 'edit.icon_choose')}
                        </button>
                    </div>
                    {icons && <IconPicker value={draft.icon} onChange={(icon) => change({ icon })} />}
                    <div role='radiogroup' aria-label={t('edit.colour')} className='cmdt-tones'>
                        {TONES.map((tone) => (
                            <label key={tone} className='cmdt-tone' data-tone={tone}>
                                <input type='radio' name={`${id}-tone`} checked={draft.tone === tone} onChange={() => change({ tone })} />
                                {t(`tone.${tone}`)}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <div className={cn('cmdt-field')}>
                    <label htmlFor={`${id}-section`}>{t('edit.section')}</label>
                    <Input id={`${id}-section`} list={`${id}-sections`} value={draft.section ?? ''} maxLength={40} placeholder={t('edit.section_help')} onChange={(event) => change({ section: event.target.value })} />
                    <datalist id={`${id}-sections`}>
                        {sections.map((name) => (
                            <option key={name} value={name} />
                        ))}
                    </datalist>
                </div>
                <Switch label={t('edit.ask')} description={t('edit.ask_help')} checked={draft.ask} onChange={(ask) => change({ ask })} controlPosition='end' />
                {wrong && (
                    <p role='alert' className='cmdt-wrong'>
                        {wrong}
                    </p>
                )}
            </form>
            <Dialog.Footer>
                <Button className='cmdt-word' isSecondary color='grey' onClick={onClose}>
                    {t('cancel')}
                </Button>
                <Button className='cmdt-word' type='submit' form={`${id}-edit`} disabled={!ready} isLoading={busy}>
                    {t('save')}
                </Button>
            </Dialog.Footer>
        </Dialog>
    );
}

/** One choice in each line. Empty lines may stand there while somebody writes. */
function Choices({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
    const [text, setText] = useState(value.join('\n'));
    return (
        <textarea
            rows={4}
            className='cmdt-area'
            dir='ltr'
            value={text}
            onChange={(event) => {
                setText(event.target.value);
                onChange([...new Set(event.target.value.split('\n').map((line) => line.trim().slice(0, 100)).filter(Boolean))].slice(0, 50));
            }}
        />
    );
}
