import { cn } from '@pterodactyl/sdk';
import { ArrowDownToLine } from 'lucide-react';
import { flushSync } from 'react-dom';
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from 'react';
import type { Prefs } from '../prefs';
import { plainDigits, useWords } from '../words';
import type { Look } from './ansi';
import type { Feed, Line } from './feed';
import { marks, pieces, type Word } from './marks';
import { Rows, type Hit, type Shown } from './rows';
import { useVersion } from './useFeed';

const TIME = 9;
const PAD = 12;
/** Rows drawn above and below what is seen, so that quick scrolling shows no gaps. */
const MORE = 12;

export interface Hits {
    count: number;
    at: number;
    /** Lines hidden by a pattern. */
    hidden: number;
    /** Hits in lines that are not shown. */
    missed: number;
}
export interface OutputHandle {
    step: (by: 1 | -1) => void;
    end: () => void;
    /** Everything that is shown now, without colours. */
    text: () => string;
}

const styleOf = ({ color, back, bold, dim, italic, under, strike, turned }: Look): CSSProperties | undefined => {
    if (!color && !back && !bold && !dim && !italic && !under && !strike && !turned) return undefined;
    const [front, behind] = turned ? [back ?? 'var(--terminal-background)', color ?? 'var(--terminal-foreground)'] : [color, back];
    return { color: front, backgroundColor: behind, fontWeight: bold ? 700 : undefined, opacity: dim ? 0.7 : undefined, fontStyle: italic ? 'italic' : undefined, textDecoration: [under && 'underline', strike && 'line-through'].filter(Boolean).join(' ') || undefined };
};

interface RowProps {
    one: Shown;
    part: number;
    top: number;
    times: boolean;
    locale: string;
    words: readonly Word[];
    find: string;
    current: Hit | null;
}
/** One row. A long line has several; only its first one says when it came. */
const Row = memo(function Row({ one, part, top, times, locale, words, find, current }: RowProps) {
    const { line } = one;
    const [from, to] = [one.breaks[part], one.breaks[part + 1] ?? line.plain.length];
    const cut = pieces(line, marks(line, words, find, current), from, to);
    return (
        <div className='cmdt-row' data-line={line.id} data-from={from} data-level={line.level || undefined} data-own={line.own || undefined} style={{ transform: `translateY(calc(${top} * var(--cmdt-row)))` }}>
            {times && <span className='cmdt-time'>{part === 0 && line.at !== null ? new Date(line.at).toLocaleTimeString(plainDigits(locale), { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : ''}</span>}
            <span className='cmdt-text'>
                {cut.map((piece, n) =>
                    piece.href ? (
                        <a key={n} href={piece.href} target='_blank' rel='noopener noreferrer nofollow' data-hit={piece.hit} style={styleOf(piece.look)}>
                            {piece.text}
                        </a>
                    ) : piece.word || piece.hit ? (
                        <span key={n} data-word={piece.word} data-hit={piece.hit} style={styleOf(piece.look)}>
                            {piece.text}
                        </span>
                    ) : (
                        <span key={n} style={styleOf(piece.look)}>
                            {piece.text}
                        </span>
                    )
                )}
            </span>
        </div>
    );
});

interface Spot {
    line: number;
    letter: number;
}
/** The letter of a line where a selection begins or ends. */
function spotOf(node: Node | null, offset: number): Spot | null {
    const row = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>('.cmdt-row');
    const text = row?.querySelector('.cmdt-text');
    if (!row || !text || !node) return null;
    const range = document.createRange();
    range.selectNodeContents(text);
    // Inside the time in front of the text, the text begins there.
    if (!text.contains(node) && node !== row) return { line: Number(row.dataset.line), letter: Number(row.dataset.from) };
    range.setEnd(node, offset);
    return { line: Number(row.dataset.line), letter: Number(row.dataset.from) + range.toString().length };
}

interface OutputProps {
    feed: Feed;
    prefs: Prefs;
    only: boolean;
    find: string;
    /** Shows also what the patterns of this person hide. */
    bare: boolean;
    onHits: (hits: Hits) => void;
    empty: string;
    handle: Ref<OutputHandle>;
}

/**
 * The lines of the console. Only the rows on the screen exist in the page, so a flood of lines costs as much as a quiet server.
 * It follows the newest line until somebody scrolls up or marks something.
 */
export default function Output({ feed, prefs, only, find, bare, onHits, empty, handle }: OutputProps) {
    const { t, locale, dir } = useWords();
    const version = useVersion(feed);
    const box = useRef<HTMLDivElement>(null);
    const [rows] = useState(() => new Rows());
    const [size, setSize] = useState({ width: 0, height: 0, letter: 0, row: 0 });
    const [scroll, setScroll] = useState(0);
    const [follow, setFollow] = useState(true);
    const [current, setCurrent] = useState<Hit | null>(null);
    const [pinned, setPinned] = useState<readonly Spot[]>([]);
    /** Where the page itself scrolled to; anything above it was a person. */
    const own = useRef(0);
    const before = useRef(0);
    const mostTimes = prefs.times ? TIME : 0;
    const width = size.letter ? Math.max(10, Math.floor((size.width - 2 * PAD) / size.letter) - mostTimes) : 0;
    const hide = useMemo(() => (bare ? [] : prefs.hide.map((one) => one.toLowerCase())), [prefs.hide, bare]);
    const seen = size.height > 0 && width > 0;

    // Worked out while drawing: `rows` remembers what it knows and only adds what is new.
    if (seen) rows.update(feed.lines, { width, hide, only, find });
    const count = rows.end - rows.start;
    const lost = rows.start;

    // How big a letter is. The font can arrive late, and the box can change at any time.
    useLayoutEffect(() => {
        const element = box.current;
        if (!element) return;
        const measure = () => {
            // The panel keeps the page of the console on every page of a server, only hidden: there is nothing to measure then.
            if (!element.clientHeight) return setSize((now) => (now.height ? { ...now, width: 0, height: 0 } : now));
            const probe = document.createElement('span');
            probe.className = 'cmdt-probe';
            probe.textContent = 'M'.repeat(100);
            element.append(probe);
            const { width, height } = probe.getBoundingClientRect();
            probe.remove();
            const next = { width: element.clientWidth, height: element.clientHeight, letter: width / 100, row: height };
            setSize((now) => (now.width === next.width && now.height === next.height && now.letter === next.letter && now.row === next.row ? now : next));
        };
        // The browser tells the first size too, still before it paints. Asked for here, it had to work out the whole page in between.
        const watch = new ResizeObserver(() => {
            const wide = element.clientWidth;
            flushSync(measure);
            // The first lines can bring a scrollbar, and then less fits into one.
            if (element.clientWidth !== wide) flushSync(measure);
        });
        watch.observe(element);
        document.fonts?.addEventListener('loadingdone', measure);
        return () => {
            watch.disconnect();
            document.fonts?.removeEventListener('loadingdone', measure);
        };
    }, [prefs.size]);

    // Stay at the end, or at the lines being read while older ones go away above them.
    useLayoutEffect(() => {
        const element = box.current;
        if (!element || !seen) return;
        const gone = lost - before.current;
        before.current = lost;
        if (follow) element.scrollTop = element.scrollHeight;
        else if (gone > 0) element.scrollTop -= gone * size.row;
        own.current = element.scrollTop;
        setScroll(element.scrollTop);
    }, [version, follow, count, lost, seen, size]);

    const scrolled = () => {
        const element = box.current;
        if (!element) return;
        const top = element.scrollTop;
        const atEnd = element.scrollHeight - element.clientHeight - top < size.row / 2;
        if (atEnd && !pinned.length) setFollow(true);
        else if (top < own.current - 1) setFollow(false);
        own.current = top;
        setScroll(top);
    };

    const show = useCallback(
        (hit: Hit) => {
            const row = rows.rowOf(hit.line, hit.from);
            const element = box.current;
            if (row < 0 || !element) return;
            setFollow(false);
            element.scrollTop = (row - rows.start) * size.row - element.clientHeight / 2;
            own.current = element.scrollTop;
            setScroll(element.scrollTop);
        },
        [rows, size.row]
    );
    const at = current ? rows.hits.findIndex((one) => one.line === current.line && one.from === current.from) : -1;
    const hits = rows.hits.length;
    const { hidden, missed } = rows;
    useEffect(() => onHits({ count: hits, at, hidden, missed }), [hits, at, hidden, missed, onHits]);
    // Another word: begin with the newest place that has it.
    useEffect(() => {
        const hit = find ? (rows.hits.at(-1) ?? null) : null;
        setCurrent(hit);
        if (hit) show(hit);
    }, [find, only, bare, rows, show]);

    useImperativeHandle(
        handle,
        () => ({
            step: (by) => {
                const all = rows.hits;
                if (!all.length) return;
                const hit = all[at < 0 ? all.length - 1 : (at + by + all.length) % all.length];
                setCurrent(hit);
                show(hit);
            },
            end: () => setFollow(true),
            text: () => rows.shown.map((one) => one.line.plain).join('\n'),
        }),
        [rows, at, show]
    );

    // Rows where a selection begins or ends stay in the page, so that it survives scrolling.
    useEffect(() => {
        const changed = () => {
            const selection = getSelection();
            const inside = selection && !selection.isCollapsed && box.current?.contains(selection.anchorNode) && box.current.contains(selection.focusNode);
            const spots = inside ? [spotOf(selection.anchorNode, selection.anchorOffset), spotOf(selection.focusNode, selection.focusOffset)].filter((one) => one !== null) : [];
            setPinned((now) => (now.length === 0 && spots.length === 0 ? now : spots));
            if (spots.length) setFollow(false);
        };
        document.addEventListener('selectionchange', changed);
        return () => document.removeEventListener('selectionchange', changed);
    }, []);

    /** What is marked, line by line as the server wrote it: no colours, no times, no breaks where a row was full. */
    const copy = (event: React.ClipboardEvent) => {
        if (pinned.length < 2) return;
        const [a, b] = [...pinned].sort((one, two) => one.line - two.line || one.letter - two.letter);
        const lines = rows.shown.filter(({ line }) => line.id >= a.line && line.id <= b.line).map(({ line }) => line.plain.slice(line.id === a.line ? a.letter : 0, line.id === b.line ? b.letter : undefined));
        event.clipboardData.setData('text/plain', lines.join('\n'));
        event.preventDefault();
    };

    const drawn: { one: Shown; part: number }[] = [];
    if (seen && count) {
        const first = Math.max(0, Math.floor((follow ? count * size.row - size.height : scroll) / size.row) - MORE);
        const last = Math.min(count, first + Math.ceil(size.height / size.row) + 2 * MORE);
        const around = new Set(pinned.map((spot) => rows.rowOf(spot.line, spot.letter) - rows.start).filter((row) => row >= 0 && (row < first || row >= last)));
        const add = (row: number) => {
            const one = rows.shown[rows.at(row + rows.start)];
            drawn.push({ one, part: row + rows.start - one.top });
        };
        [...around].filter((row) => row < first).sort((x, y) => x - y).forEach(add);
        for (let row = first; row < last; row++) add(row);
        [...around].filter((row) => row >= last).sort((x, y) => x - y).forEach(add);
    }

    return (
        <div translate='no' className='cmdt-output' style={{ '--cmdt-size': `${prefs.size}px` } as CSSProperties}>
            <div ref={box} className='cmdt-scroll' role='log' aria-live='off' aria-label={t('title_console')} tabIndex={0} dir='ltr' onScroll={scrolled} onWheel={(event) => event.deltaY < 0 && count * size.row > size.height && setFollow(false)} onCopy={copy}>
                <div className='cmdt-rows' style={{ height: `calc(${count} * var(--cmdt-row) + ${PAD}px)` }}>
                    {drawn.map(({ one, part }) => (
                        <Row key={`${one.line.id}:${part}`} one={one} part={part} top={one.top + part - lost} times={prefs.times} locale={locale} words={prefs.words} find={find} current={current?.line === one.line.id ? current : null} />
                    ))}
                </div>
            </div>
            {seen && !count && <p dir={dir} className='cmdt-nothing'>{feed.lines.length ? t('output.filtered') : empty}</p>}
            <button type='button' className={cn('cmdt-end', !follow && count * size.row > size.height && 'cmdt-end-on')} tabIndex={follow ? -1 : 0} aria-hidden={follow} onClick={() => (getSelection()?.removeAllRanges(), setPinned([]), setFollow(true))}>
                <ArrowDownToLine aria-hidden />
                {t('output.end')}
            </button>
        </div>
    );
}
