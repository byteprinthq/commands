import { Button, cn, Dialog, http, Input, Switch } from '@pterodactyl/sdk';
import { ChevronRight, CornerDownLeft, History, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useGame, usePeople, type State } from './api';
import Plain from './output/Plain';
import type { Feed } from './output/feed';
import { useHistory, usePrefs } from './prefs';
import { suggest, type Entry } from './suggest';
import { plainDigits, useGameWords, useWords } from './words';
import { mark } from './mark';

const none: Entry[] = [];
/** Lines that can be sent at once. */
const MOST = 50;

interface TypeLineProps {
    uuid: string;
    feed: Feed;
    game: string | null;
    state: State | null;
    away: boolean;
    seed?: readonly string[];
    onSent: () => void;
}

/** Where commands are typed: with suggestions, what was typed before, and several lines that are sent one after the other. */
export default function TypeLine({ uuid, feed, game, state, away, seed, onSent }: TypeLineProps) {
    const { t, problem, locale } = useWords();
    const { t: say } = useGameWords();
    const id = useId();
    const [prefs, change] = usePrefs();
    const past = useHistory(uuid);
    const [value, setValue] = useState(feed.draft);
    const [open, setOpen] = useState(false);
    const [picked, setPicked] = useState(-1);
    const [back, setBack] = useState(-1);
    const [sending, setSending] = useState<{ done: number; all: number } | null>(null);
    const [wrong, setWrong] = useState<string | null>(null);
    const [list, setList] = useState(false);
    const field = useRef<HTMLTextAreaElement>(null);
    const known = prefs.game === 'none' ? null : (prefs.game ?? game);
    const entries = useGame(known)?.commands ?? none;
    const several = value.includes('\n');
    const wanted = open && !several && value.includes(' ') && entries.some(([use]) => use.split(' ')[0].toLowerCase() === value.replace(/^\//, '').split(' ')[0].toLowerCase() && /<(player|target)>/.test(use));
    const people = usePeople(uuid, wanted, feed, locale);
    const { list: found, hint } = useMemo(() => (open && !several ? suggest(value, entries, people, say) : { list: [], hint: null }), [open, several, value, entries, people, say]);
    const off = away || state === 'offline';

    // What the panel's own console remembers is taken over once.
    const { add, takeOver } = past;
    useEffect(() => {
        if (seed?.length && !past.list.length) takeOver([...seed].reverse());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useLayoutEffect(() => {
        const element = field.current;
        if (!element) return;
        element.style.height = 'auto';
        element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
    }, [value]);

    const write = (text: string, typed = false) => {
        feed.draft = text;
        setValue(text);
        setOpen(typed);
        setPicked(-1);
        setWrong(null);
        if (typed) setBack(-1);
    };
    const take = (line: string) => {
        write(line, true);
        field.current?.focus();
    };
    const step = (by: number) => {
        const next = Math.min(past.list.length - 1, Math.max(-1, back + by));
        write(next < 0 ? '' : past.list[next]);
        setBack(next);
        requestAnimationFrame(() => field.current?.setSelectionRange(9e9, 9e9));
    };
    /** What waits to be sent. While a slow panel answers, the next line can be typed and sent already. */
    const queue = useRef<string[]>([]);
    const send = async () => {
        const lines = value.split('\n').map((line) => line.trim()).filter(Boolean);
        if (!lines.length || off) return;
        if (lines.length > MOST) return setWrong(t('type.many', { most: MOST }));
        const busy = queue.current.length > 0;
        queue.current.push(...lines);
        setSending((now) => ({ done: now?.done ?? 0, all: (now?.all ?? 0) + lines.length }));
        write('');
        setBack(-1);
        onSent();
        if (busy) return;
        try {
            while (queue.current.length) {
                await http.post(`/api/client/servers/${uuid}/command`, { command: queue.current[0] });
                add([queue.current.shift()!]);
                setSending((now) => now && { ...now, done: now.done + 1 });
                // Some start scripts take what arrives together for one command.
                if (queue.current.length) await new Promise((wait) => setTimeout(wait, 200));
            }
        } catch (error) {
            // What was not sent comes back, before what was typed meanwhile.
            write([...queue.current, ...(feed.draft ? [feed.draft] : [])].join('\n'));
            queue.current = [];
            setWrong(problem(error));
        }
        setSending(null);
    };
    const press = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.nativeEvent.isComposing) return;
        const { key } = event;
        const stop = () => event.preventDefault();
        if (key === 'Enter' && !event.shiftKey) {
            stop();
            if (picked >= 0 && found[picked]) take(found[picked].line);
            else void send();
        } else if (key === 'Tab' && !event.shiftKey && found.length) {
            stop();
            take(found[Math.max(0, picked)].line);
        } else if (key === 'Escape' && (found.length || hint)) {
            stop();
            event.stopPropagation();
            setOpen(false);
        } else if (key === 'r' && event.ctrlKey && !event.shiftKey) {
            stop();
            setList(true);
        } else if (!several && (key === 'ArrowUp' || key === 'ArrowDown')) {
            stop();
            const by = key === 'ArrowUp' ? 1 : -1;
            // The list lies above the line, its best answer at the bottom.
            if (found.length && value) setPicked((now) => Math.max(-1, Math.min(found.length - 1, now + by)));
            else step(by);
        }
    };

    return (
        <div className='cmdt-type'>
            {(found.length > 0 || hint) && (
                <div className='cmdt-suggest'>
                    {hint && (
                        <p className='cmdt-hint'>
                            <bdi translate='no' className='cmdt-hint-use' dir='ltr'>
                                {hint.parts.map((part, n) => (
                                    <Fragment key={n}>
                                        <bdi translate='no' dir='ltr' data-now={n === hint.now || undefined}>
                                            {part.replace(/(\w+)(?=[>\]]$)/, (name) => (/^[<[]/.test(part) ? say(`v.${name}`) || name : name))}
                                        </bdi>{' '}
                                    </Fragment>
                                ))}
                            </bdi>
                            <span>{say(hint.about)}</span>
                        </p>
                    )}
                    <ul id={`${id}-list`} role='listbox' aria-label={t('type.suggestions')} hidden={!found.length}>
                        {found.map((one, n) => (
                            <li key={one.line} id={`${id}-${n}`} role='option' aria-selected={n === picked} onPointerDown={(event) => event.preventDefault()} onClick={() => take(one.line)}>
                                <bdi translate='no' dir='ltr'>{one.show}</bdi>
                                {one.about && <span>{say(one.about)}</span>}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            <div className='cmdt-typing' data-off={off || undefined}>
                <ChevronRight className='cmdt-arrow' aria-hidden />
                <textarea
                    ref={field}
                    rows={1}
                    dir='ltr'
                    value={value}
                    disabled={off}
                    aria-label={t('type.label')}
                    placeholder={t(away ? 'type.away' : state === 'offline' ? 'type.offline' : 'type.empty')}
                    role='combobox'
                    aria-expanded={found.length > 0}
                    aria-controls={`${id}-list`}
                    aria-autocomplete='list'
                    aria-activedescendant={picked >= 0 ? `${id}-${picked}` : undefined}
                    autoCapitalize='none'
                    autoCorrect='off'
                    autoComplete='off'
                    spellCheck={false}
                    enterKeyHint='send'
                    onChange={(event) => write(event.target.value, true)}
                    onKeyDown={press}
                    onBlur={() => setOpen(false)}
                />
                {sending && sending.all > 1 ? <span className='cmdt-several' role='status'>{t('type.sending', { ...sending })}</span> : several && <span className='cmdt-several'>{t('type.lines', { count: value.split('\n').filter((line) => line.trim()).length })}</span>}
                <Plain label={t('past.title')} onClick={() => setList(true)}>
                    <History aria-hidden />
                </Plain>
                <Plain label={t('type.send')} disabled={off || !value.trim()} onClick={() => void send()}>
                    <CornerDownLeft className='cmdt-send' aria-hidden />
                </Plain>
            </div>
            {wrong && (
                <p role='alert' className='cmdt-wrong'>
                    {wrong}
                </p>
            )}
            {list && (
                <Past
                    list={past.list}
                    times={past.times}
                    forget={past.forget}
                    remember={prefs.remember}
                    onRemember={(remember) => change((now) => ({ ...now, remember }))}
                    onClose={() => setList(false)}
                    onPick={(line) => {
                        setList(false);
                        write(line);
                        requestAnimationFrame(() => field.current?.focus());
                    }}
                />
            )}
        </div>
    );
}

/** Everything that was sent from this browser, to search in. */
function Past({ list, times, forget, remember, onRemember, onPick, onClose }: { list: readonly string[]; times: Record<string, number>; remember: boolean; onRemember: (on: boolean) => void; forget: (line: string | null) => void; onPick: (line: string) => void; onClose: () => void }) {
    const { t, locale } = useWords();
    const [word, setWord] = useState('');
    // Of today the time is enough.
    const when = (at: number) => {
        const day = new Date(at).toDateString() === new Date().toDateString();
        return new Intl.DateTimeFormat(plainDigits(locale), day ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' }).format(at);
    };
    const found = list.filter((line) => line.toLowerCase().includes(word.trim().toLowerCase()));
    return (
        <Dialog open onClose={onClose} title={t('past.title')} description={t('past.about')}>
            <div ref={mark} className='cmdt-form'>
                <Input autoFocus aria-label={t('past.search')} placeholder={t('past.search')} value={word} onChange={(event) => setWord(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && found[0] && onPick(found[0])} />
                {found.length ? (
                    <ul className='cmdt-kept cmdt-past'>
                        {found.map((line) => (
                            <li key={line}>
                                <button type='button' dir='ltr' onClick={() => onPick(line)}>
                                    {line}
                                </button>
                                {times[line] !== undefined && (
                                    <time className='cmdt-help' dateTime={new Date(times[line]).toISOString()}>
                                        {when(times[line])}
                                    </time>
                                )}
                                <Plain label={t('past.forget', { name: line })} onClick={() => forget(line)}>
                                    <Trash2 aria-hidden />
                                </Plain>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className={cn('cmdt-help')}>{t(list.length ? 'past.none' : 'past.empty')}</p>
                )}
                <Switch label={t('past.remember')} description={t('past.remember_help')} checked={remember} onChange={onRemember} controlPosition='end' />
            </div>
            <Dialog.Footer>
                <Button className='cmdt-word' isSecondary color='grey' disabled={!list.length} onClick={() => forget(null)}>
                    {t('past.all')}
                </Button>
                <Button className='cmdt-word' onClick={onClose}>{t('done')}</Button>
            </Dialog.Footer>
        </Dialog>
    );
}
