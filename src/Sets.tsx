import { Button, Dialog, NamedIcon } from '@pterodactyl/sdk';
import { useState } from 'react';
import type { Command, Definition, GameFile, Scope } from './api';
import { dangerous } from './danger';
import { For } from './Manage';
import { asQuestion, useGameWords, useWords } from './words';
import { mark } from './mark';

interface SetsProps {
    game: GameFile;
    scopes: readonly Scope[];
    there: readonly Command[];
    busy: boolean;
    wrong: string | null;
    onAdd: (commands: Definition[], scope: Scope) => void;
    onClose: () => void;
}

/** Ready commands of the game, in the language of the person who adds them. */
export default function Sets({ game, scopes, there, busy, wrong, onAdd, onClose }: SetsProps) {
    const { t } = useWords();
    const { t: say, locale } = useGameWords();
    const known = new Set(there.map((one) => one.steps[0].run));
    /** "%m5%" is a sentence for the players. */
    const text = (raw: string) => raw.replace(/%(\w+)%/g, (_, key: string) => say(`say_${key}`));
    const all: Definition[] = game.sets.map((one) => ({
        name: say(one.name),
        icon: one.icon,
        tone: one.tone,
        section: say(`in_${one.section}`),
        ask: one.ask ?? false,
        steps: one.steps.map((step) => ({ ...step, run: text(step.run) })),
        fields: one.fields.map((field) => ({ key: field.key, type: field.type, label: asQuestion(say(`v.${field.key}`), locale), need: field.need ?? true, secret: field.secret ?? false, usual: field.usual ? text(field.usual) : null, min: field.min ?? null, max: field.max ?? null, choices: field.choices ?? [] })),
    }));
    const isThere = (one: Definition) => known.has(one.steps[0].run);
    const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
    const fresh = all.flatMap((one, n) => (isThere(one) ? [] : [n]));
    const [scope, setScope] = useState<Scope>(scopes.includes('server') ? 'server' : scopes[0]);
    const flip = (n: number) =>
        setPicked((now) => {
            const next = new Set(now);
            if (!next.delete(n)) next.add(n);
            return next;
        });
    return (
        <Dialog open onClose={onClose} title={t('sets.title')} description={t('sets.about')}>
            <div ref={mark} className='cmdt-form'>
                {fresh.length > 0 && (
                    <button type='button' className='cmdt-link' onClick={() => setPicked(new Set(picked.size === fresh.length ? [] : fresh))}>
                        {picked.size === fresh.length ? t('sets.nothing') : t('sets.all', { count: fresh.length })}
                    </button>
                )}
                <ul className='cmdt-sets'>
                    {all.map((one, n) => (
                        <li key={n}>
                            <button type='button' aria-pressed={picked.has(n)} onClick={() => flip(n)}>
                                <span className='cmdt-list-icon' data-tone={one.tone}>
                                    <NamedIcon name={one.icon!} aria-hidden />
                                </span>
                                <span className='cmdt-list-name'>
                                    <span>{one.name}</span>
                                    <code dir='ltr'>{one.steps[0].run}</code>
                                    {one.steps.length > 1 && (
                                        <span className='cmdt-help'>
                                            {t('sets.ends', { count: one.steps.length })} <code dir='ltr'>{one.steps.at(-1)!.run}</code>
                                        </span>
                                    )}
                                </span>
                                {(one.ask || one.steps.some((step) => dangerous(step.run, game))) && <span className='cmdt-help'>{t('sets.asks')}</span>}
                                {isThere(one) && <span className='cmdt-help'>{t('sets.there')}</span>}
                            </button>
                        </li>
                    ))}
                </ul>
                <For scopes={scopes} scope={scope} onChange={setScope} />
                {wrong && (
                    <p role='alert' className='cmdt-wrong'>
                        {wrong}
                    </p>
                )}
            </div>
            <Dialog.Footer>
                <Button className='cmdt-word' isSecondary color='grey' onClick={onClose}>
                    {t('cancel')}
                </Button>
                <Button className='cmdt-word' isLoading={busy} disabled={!picked.size} onClick={() => onAdd(all.filter((_, n) => picked.has(n)), scope)}>
                    {picked.size ? t('sets.add', { count: picked.size }) : t('options.add')}
                </Button>
            </Dialog.Footer>
        </Dialog>
    );
}
