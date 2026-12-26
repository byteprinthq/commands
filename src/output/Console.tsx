import { cn, toast } from '@pterodactyl/sdk';
import { ArrowDown, ArrowUp, Copy, Maximize2, Minimize2, Search, SlidersHorizontal, TriangleAlert, X } from 'lucide-react';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Quick, Waiting } from '../Quick';
import TypeLine from '../TypeLine';
import { type All, type LinkButton, type State } from '../api';
import { useSaid } from '../plans';
import { usePrefs } from '../prefs';
import { useWords } from '../words';
import Options from './Options';
import Plain from './Plain';
import Output, { type Hits, type OutputHandle } from './Output';
import { useFeed } from './useFeed';

export interface ConsoleProps {
    uuid: string;
    path: string;
    all: All | undefined;
    state: State | null;
    /** The connection to the server is down. */
    away?: boolean;
    /** May send commands. */
    allowed: boolean;
    small?: boolean;
    full?: boolean;
    onFull?: () => void;
    seed?: readonly string[];
    className?: string;
}

/** Output, own buttons and the line to type in: the same on the console page, on the whole screen and in the small console. */
export default function Console({ uuid, path, all, state, away = false, allowed, small = false, full = false, onFull, seed, className }: ConsoleProps) {
    const { t } = useWords();
    const feed = useFeed(uuid);
    // Said by the panel along with the server, so it costs no request.
    const links = useSaid<{ links?: LinkButton[] }>('commands', uuid)?.links ?? [];
    const [prefs, setPrefs] = usePrefs();
    const [only, setOnly] = useState(false);
    const [searching, setSearching] = useState(false);
    const [find, setFind] = useState('');
    const [hits, setHits] = useState<Hits>({ count: 0, at: -1, hidden: 0, missed: 0 });
    /** Hidden lines are shown until the page is left. */
    const [bare, setBare] = useState(false);
    const [options, setOptions] = useState(false);
    const output = useRef<OutputHandle>(null);
    const field = useRef<HTMLInputElement>(null);
    const told = useCallback((next: Hits) => setHits((now) => (Object.entries(next).every(([key, value]) => now[key as keyof Hits] === value) ? now : next)), []);
    const patterns = prefs.hide.length > 0;

    const search = () => {
        setSearching(true);
        requestAnimationFrame(() => field.current?.select());
    };
    const done = () => {
        setSearching(false);
        setFind('');
    };
    const copy = async () => {
        const text = output.current?.text() ?? '';
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            // Without https the browser only knows the old way.
            const area = document.createElement('textarea');
            area.value = text;
            area.style.cssText = 'position:fixed;opacity:0';
            document.body.append(area);
            area.select();
            document.execCommand('copy');
            area.remove();
        }
        toast.success(t('output.copied', { count: text ? text.split('\n').length : 0 }));
    };

    return (
        <section
            aria-label={t('title_console')}
            className={cn('cmdt-console', small && 'cmdt-console-small', className)}
            onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
                    event.preventDefault();
                    search();
                }
            }}
        >
            <div className='cmdt-tools' role='toolbar' aria-label={t('output.tools')}>
                {searching ? (
                    <div className='cmdt-find' role='search' onKeyDown={(event) => event.key === 'Escape' && (event.stopPropagation(), done())}>
                        <Search aria-hidden />
                        <input
                            ref={field}
                            autoFocus
                            value={find}
                            aria-label={t('output.search')}
                            placeholder={t('output.search')}
                            spellCheck={false}
                            onChange={(event) => setFind(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') output.current?.step(event.shiftKey ? 1 : -1);
                            }}
                        />
                        <span className='cmdt-count' role='status'>
                            {find ? (hits.count ? t('output.hits', { at: hits.at + 1, all: hits.count }) : hits.missed ? '' : t('output.no_hits')) : ''}
                        </span>
                        <Plain label={t('output.previous')} disabled={!hits.count} onClick={() => output.current?.step(-1)}>
                            <ArrowUp aria-hidden />
                        </Plain>
                        <Plain label={t('output.next')} disabled={!hits.count} onClick={() => output.current?.step(1)}>
                            <ArrowDown aria-hidden />
                        </Plain>
                        <Plain label={t('output.search_close')} onClick={done}>
                            <X aria-hidden />
                        </Plain>
                    </div>
                ) : (
                    <>
                        <button type='button' className='cmdt-only' aria-pressed={only} onClick={() => setOnly(!only)}>
                            <TriangleAlert aria-hidden />
                            <span>{t('output.only')}</span>
                        </button>
                        <span className='cmdt-gap' />
                        <Plain label={t('output.search')} onClick={search}>
                            <Search aria-hidden />
                        </Plain>
                        <Plain label={t('output.copy')} onClick={() => void copy()}>
                            <Copy aria-hidden />
                        </Plain>
                        <Plain label={t('options.title')} onClick={() => setOptions(true)}>
                            <SlidersHorizontal aria-hidden />
                        </Plain>
                        {onFull && (
                            <Plain label={t(full ? 'output.full_off' : 'output.full')} onClick={onFull}>
                                {full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
                            </Plain>
                        )}
                    </>
                )}
            </div>
            {((patterns && (bare || hits.hidden > 0)) || (!!find && hits.missed > 0)) && (
                <div className='cmdt-away'>
                    <span role='status'>{find && hits.missed > 0 ? t('output.missed', { count: hits.missed }) : bare ? t('output.bare') : t('output.hidden', { count: hits.hidden })}</span>
                    <button type='button' className='cmdt-link' onClick={() => (bare && !(find && hits.missed > 0) ? setBare(false) : (setBare(true), find && hits.missed > 0 && setOnly(false)))}>
                        {t(bare && !(find && hits.missed > 0) ? 'output.hide_again' : 'output.show_hidden')}
                    </button>
                </div>
            )}
            <Output feed={feed} prefs={prefs} only={only} find={find} bare={bare} onHits={told} empty={t(state === 'offline' ? 'output.empty_offline' : 'output.empty')} handle={output} />
            {allowed && (
                <>
                    <Waiting path={path} started={all?.runs} />
                    <TypeLine uuid={uuid} feed={feed} game={all?.game ?? null} state={state} away={away} seed={seed} onSent={() => output.current?.end()} />
                    {all && <Quick uuid={uuid} path={path} all={all} links={links} feed={feed} small={small} off={state === 'offline'} />}
                </>
            )}
            {!allowed && links.length > 0 && <Quick uuid={uuid} path={path} all={undefined} links={links} feed={feed} small={small} off />}
            {options && <Options prefs={prefs} change={setPrefs} guessed={all?.game ?? null} allowed={allowed} feed={feed} onClose={() => setOptions(false)} />}
        </section>
    );
}
