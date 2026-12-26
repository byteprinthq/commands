import { Button, Dialog, Input, Select, Switch } from '@pterodactyl/sdk';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { GAMES } from '../api';
import { sideOn, type Prefs } from '../prefs';
import { useWords } from '../words';
import Plain from './Plain';
import type { Feed } from './feed';
import { TONES, type Tone } from './marks';
import { mark } from '../mark';

interface OptionsProps {
    prefs: Prefs;
    change: (change: (now: Prefs) => Prefs) => void;
    guessed: string | null;
    allowed: boolean;
    feed: Feed;
    onClose: () => void;
}

/** How the console looks for this person, in this browser. Everything works at once. */
export default function Options({ prefs, change, guessed, allowed, feed, onClose }: OptionsProps) {
    const { t } = useWords();
    const id = useId();
    const [word, setWord] = useState('');
    const [tone, setTone] = useState<Tone>('yellow');
    const [hide, setHide] = useState('');
    const size = (by: number) => change((now) => ({ ...now, size: Math.min(22, Math.max(10, now.size + by)) }));

    return (
        <Dialog open onClose={onClose} title={t('options.title')}>
            <div ref={mark} className='cmdt-form'>
                <div className='cmdt-line'>
                    <span id={`${id}-size`}>{t('options.size')}</span>
                    <div role='group' aria-labelledby={`${id}-size`} className='cmdt-stepper'>
                        <Plain label={t('options.smaller')} disabled={prefs.size <= 10} onClick={() => size(-1)}>
                            <Minus aria-hidden />
                        </Plain>
                        <output>{prefs.size}</output>
                        <Plain label={t('options.bigger')} disabled={prefs.size >= 22} onClick={() => size(1)}>
                            <Plus aria-hidden />
                        </Plain>
                    </div>
                </div>
                <Switch label={t('options.times')} description={t('options.times_help')} checked={prefs.times} onChange={(times) => change((now) => ({ ...now, times }))} controlPosition='end' />
                {sideOn.now && <Switch label={t('options.side')} description={t('options.side_help')} checked={prefs.side} onChange={(side) => change((now) => ({ ...now, side }))} controlPosition='end' />}
                {allowed && (
                    <div className='cmdt-field'>
                        <label htmlFor={`${id}-game`}>{t('options.game')}</label>
                        <Select
                            id={`${id}-game`}
                            value={prefs.game ?? 'auto'}
                            onChange={(game) => change((now) => ({ ...now, game: game === 'auto' ? null : String(game) }))}
                            options={[{ value: 'auto', label: guessed ? t('options.game_auto', { name: t(`game.${guessed}`) }) : t('options.game_unknown') }, ...GAMES.map((game) => ({ value: game, label: t(`game.${game}`) })), { value: 'none', label: t('options.game_none') }]}
                        />
                    </div>
                )}
                <form
                    className='cmdt-field'
                    onSubmit={(event) => {
                        event.preventDefault();
                        const text = word.trim();
                        if (text) change((now) => ({ ...now, words: [...now.words.filter((one) => one.text !== text), { text, tone }].slice(-50) }));
                        setWord('');
                    }}
                >
                    <label htmlFor={`${id}-word`}>{t('options.words')}</label>
                    <p className='cmdt-help'>{t('options.words_help')}</p>
                    <div className='cmdt-add'>
                        <Input id={`${id}-word`} value={word} maxLength={80} onChange={(event) => setWord(event.target.value)} />
                        <Button className='cmdt-word' type='submit' isSecondary color='grey' disabled={!word.trim()}>
                            {t('options.add')}
                        </Button>
                    </div>
                    <div role='radiogroup' aria-label={t('options.colour')} className='cmdt-tones'>
                        {TONES.map((one) => (
                            <label key={one} className='cmdt-tone' data-word={one}>
                                <input type='radio' name={`${id}-tone`} checked={tone === one} onChange={() => setTone(one)} />
                                {t(`colour.${one}`)}
                            </label>
                        ))}
                    </div>
                    {prefs.words.length > 0 && (
                        <ul className='cmdt-kept'>
                            {prefs.words.map((one) => (
                                <li key={one.text}>
                                    <span data-word={one.tone}>{one.text}</span>
                                    <Plain label={t('options.remove', { name: one.text })} onClick={() => change((now) => ({ ...now, words: now.words.filter((other) => other.text !== one.text) }))}>
                                        <Trash2 aria-hidden />
                                    </Plain>
                                </li>
                            ))}
                        </ul>
                    )}
                </form>
                <form
                    className='cmdt-field'
                    onSubmit={(event) => {
                        event.preventDefault();
                        const text = hide.trim();
                        // Only stars would hide everything.
                        if (text.replaceAll('*', '').trim()) change((now) => ({ ...now, hide: [...new Set([...now.hide, text])].slice(-50) }));
                        setHide('');
                    }}
                >
                    <label htmlFor={`${id}-hide`}>{t('options.hide')}</label>
                    <p className='cmdt-help'>{t('options.hide_help')}</p>
                    <div className='cmdt-add'>
                        <Input id={`${id}-hide`} value={hide} maxLength={120} dir='ltr' onChange={(event) => setHide(event.target.value)} />
                        <Button className='cmdt-word' type='submit' isSecondary color='grey' disabled={!hide.trim()}>
                            {t('options.add')}
                        </Button>
                    </div>
                    {prefs.hide.length > 0 && (
                        <ul className='cmdt-kept'>
                            {prefs.hide.map((one) => (
                                <li key={one}>
                                    <code dir='ltr'>{one}</code>
                                    <Plain label={t('options.remove', { name: one })} onClick={() => change((now) => ({ ...now, hide: now.hide.filter((other) => other !== one) }))}>
                                        <Trash2 aria-hidden />
                                    </Plain>
                                </li>
                            ))}
                        </ul>
                    )}
                </form>
            </div>
            <Dialog.Footer>
                <Button className='cmdt-word' isSecondary color='grey' onClick={() => (feed.clear(), onClose())}>
                    {t('options.clear')}
                </Button>
                <Button className='cmdt-word' onClick={onClose}>{t('done')}</Button>
            </Dialog.Footer>
        </Dialog>
    );
}
