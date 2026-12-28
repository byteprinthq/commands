import { Button, cn, Dialog, http, Portal, Spinner, useCurrentServer, usePanelLocation, useSendServerPower, useServerPermission, type SdkServer } from '@pterodactyl/sdk';
import { useQuery } from '@tanstack/react-query';
import { Minus, Octagon, PanelBottom, PanelRight, PictureInPicture2, Play, RotateCw, Square, SquareTerminal } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { serverPath, useCommands, usePowerState, type State } from './api';
import Plain from './output/Plain';
import { useOpen, useSaid } from './plans';
import { sideOn, usePrefs, useSidePlace, type SidePlace } from './prefs';
import { useWords } from './words';
import { below, launched, mark } from './mark';

// The console travels only when somebody opens the small one: this file is part of every page of the panel.
const Console = lazy(() => import('./output/Console'));

const phone = typeof matchMedia === 'function' ? matchMedia('(max-width: 767px)') : null;
const usePhone = () =>
    useSyncExternalStore(
        (heard) => {
            phone?.addEventListener('change', heard);
            return () => phone?.removeEventListener('change', heard);
        },
        () => phone?.matches ?? false
    );
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(Math.max(low, high), value));

/** Beside a menu at the edge of the screen, not on it: how far the page itself starts from that edge. */
function useEdge() {
    useEffect(() => {
        const page = document.querySelector('main');
        if (!page) return;
        const look = () => {
            const { left, right } = page.getBoundingClientRect();
            const from = getComputedStyle(page).direction === 'rtl' ? innerWidth - right : left;
            document.documentElement.style.setProperty('--cmdt-menu', `${from > 0 && from < innerWidth / 3 ? Math.round(from) : 0}px`);
        };
        const watch = new ResizeObserver(look);
        watch.observe(page);
        addEventListener('resize', look);
        return () => {
            watch.disconnect();
            removeEventListener('resize', look);
            document.documentElement.style.removeProperty('--cmdt-menu');
        };
    }, []);
}

/** The small console on every page of a server. On the console page itself it is not needed. */
export default function Side({ data }: { data?: SdkServer }) {
    const server = useCurrentServer() ?? data;
    const { pathname } = usePanelLocation();
    const mayListen = useServerPermission('websocket.connect');
    const [place, change] = useSidePlace();
    const [prefs] = usePrefs();
    const { t } = useWords();
    const attributes = server?.attributes;
    const open = useOpen('commands', attributes?.uuid);
    // The plan of the server may leave the small console out. Mostly the panel has said so with the server; else it is asked, and only when Plans is there.
    const said = useSaid<{ small: boolean }>('commands', attributes?.uuid);
    const { data: asked } = useQuery({
        queryKey: ['ext', 'commands', 'small', attributes?.uuid],
        queryFn: async () => (await http.get<{ small: boolean }>(`${serverPath(attributes!.uuid)}/small`)).data.small,
        enabled: open && !said && !!attributes && !!(window as unknown as { SiteConfiguration?: { extensions?: { id: string }[] } }).SiteConfiguration?.extensions?.some((one) => one.id === 'plans'),
        staleTime: 60_000,
    });
    const small = said ? said.small : asked;
    const here = open && small !== false && !!attributes && sideOn.now && prefs.side && mayListen && !/^\/server\/[^/]+\/?$/.test(pathname) && attributes.status === null && !attributes.is_transferring && !attributes.is_node_under_maintenance;

    // The key to the left of 1, on every keyboard.
    useEffect(() => {
        if (!here) return;
        const press = (event: KeyboardEvent) => {
            if (!event.ctrlKey || event.altKey || event.metaKey || event.code !== 'Backquote' || event.repeat) return;
            event.preventDefault();
            change((now) => ({ ...now, open: !now.open }));
        };
        addEventListener('keydown', press);
        return () => removeEventListener('keydown', press);
    }, [here, change]);

    if (!here || !t('side.title')) return null;
    return (
        <>
            <Launch uuid={attributes.uuid} open={place.open} onPress={() => change((now) => ({ ...now, open: !now.open }))} />
            {place.open && (
                <Portal>
                    <Window uuid={attributes.uuid} name={attributes.name} place={place} change={change} />
                </Portal>
            )}
        </>
    );
}

/**
 * On a computer it is one more row of the server's menu, so it never lies on the page. A phone folds that menu away: there it is a small button at the
 * edge, for which the page keeps room at its end (styles.css), and which steps aside while somebody scrolls down.
 */
function Launch({ uuid, open, onPress }: { uuid: string; open: boolean; onPress: () => void }) {
    const { t } = useWords();
    const wide = useWide();
    const seat = useRef<HTMLSpanElement>(null);
    // A menu of icons only has no room for a word. Roost keeps a seat in its own for that, and shows the other additions above the page.
    const [narrow, setNarrow] = useState(false);
    const [rail, setRail] = useState<Element | null>(null);
    useEffect(() => setRail(document.querySelector('.roost-rail-seat')), []);
    useEffect(() => {
        const menu = seat.current?.parentElement;
        if (!wide || !menu) return;
        const look = new ResizeObserver(() => setNarrow(menu.clientWidth > 0 && menu.clientWidth < 96));
        look.observe(menu);
        return () => look.disconnect();
    }, [wide]);
    if (!wide) return open ? null : <Portal><Small uuid={uuid} onOpen={onPress} /></Portal>;
    const tight = narrow || rail !== null;
    const row = (
        <button type='button' className={cn('cmdt-row-menu', rail && 'roost-item')} data-narrow={tight || undefined} aria-pressed={open} aria-label={t('side.name')} title={t('side.open_keys')} onClick={onPress}>
            <SquareTerminal aria-hidden />
            {!tight && <span>{t('side.name')}</span>}
            <Dot uuid={uuid} />
        </button>
    );
    return (
        <span ref={seat} className='cmdt-seat'>
            {rail ? createPortal(row, rail) : row}
        </span>
    );
}

const WIDE = '(min-width: 64rem)';
function useWide() {
    const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
    useEffect(() => {
        const media = matchMedia(WIDE);
        const changed = () => setWide(media.matches);
        media.addEventListener('change', changed);
        return () => media.removeEventListener('change', changed);
    }, []);
    return wide;
}

function Small({ uuid, onOpen }: { uuid: string; onOpen: () => void }) {
    const { t } = useWords();
    useEdge();
    const [away, setAway] = useState(false);
    const before = useRef(new WeakMap<Element, number>());
    useEffect(() => {
        const scrolled = (event: Event) => {
            const box = event.target === document ? document.scrollingElement : (event.target as Element);
            // Small lists inside the page do not count.
            if (!box || box.clientHeight < innerHeight / 2) return;
            const now = box.scrollTop;
            const was = before.current.get(box) ?? 0;
            if (Math.abs(now - was) < 4) return;
            before.current.set(box, now);
            setAway(now > was && now + box.clientHeight < box.scrollHeight - 4);
        };
        addEventListener('scroll', scrolled, { capture: true, passive: true });
        return () => removeEventListener('scroll', scrolled, { capture: true });
    }, []);
    return (
        <button ref={launched} type='button' className='cmdt-launch' data-away={away || undefined} aria-label={t('side.name')} title={t('side.open_keys')} onClick={onOpen}>
            <SquareTerminal aria-hidden />
            <Dot uuid={uuid} />
        </button>
    );
}

const tones: Record<State, string> = { running: 'good', starting: 'warn', stopping: 'warn', offline: 'off' };
function Dot({ uuid }: { uuid: string }) {
    const { t } = useWords();
    const state = usePowerState(uuid);
    return <span role='img' aria-label={state ? t(`state.${state}`) : undefined} className='cmdt-dot' data-tone={state ? tones[state] : 'off'} />;
}

interface WindowProps {
    uuid: string;
    name: string;
    place: SidePlace;
    change: (change: (now: SidePlace) => SidePlace) => void;
}
function Window({ uuid, name, place, change }: WindowProps) {
    const { t } = useWords();
    useEdge();
    const sheet = usePhone();
    const allowed = useServerPermission('control.console');
    const path = serverPath(uuid);
    const { data } = useCommands(path, allowed);
    const state = usePowerState(uuid);
    /** While it is pulled, without writing it down every time. */
    const [pulled, setPulled] = useState<Partial<SidePlace> | null>(null);
    const now = { ...place, ...pulled };
    const dock = sheet ? 'sheet' : now.dock;
    const close = () => change((one) => ({ ...one, open: false }));

    // The page makes room for a docked console, so nothing lies under it. styles.css uses these as long as the console is there.
    const side = Math.min(now.width, innerWidth * 0.6);
    const low = Math.min(now.height, innerHeight * 0.7);

    /** Pulling with mouse or finger; `move` says what a distance means. */
    const pull = (move: (dx: number, dy: number) => Partial<SidePlace>, done?: (last: Partial<SidePlace>) => void) => (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0 || (event.target as Element).closest('button') !== null) return;
        event.preventDefault();
        const { pointerId, clientX, clientY, currentTarget } = event;
        currentTarget.setPointerCapture(pointerId);
        const way = getComputedStyle(currentTarget).direction === 'rtl' ? -1 : 1;
        let last: Partial<SidePlace> = {};
        const go = (next: globalThis.PointerEvent) => {
            if (next.pointerId === pointerId) setPulled((last = move((next.clientX - clientX) * way, next.clientY - clientY)));
        };
        const end = () => {
            currentTarget.removeEventListener('pointermove', go);
            currentTarget.removeEventListener('pointerup', end);
            currentTarget.removeEventListener('pointercancel', end);
            setPulled(null);
            if (Object.keys(last).length) (done ?? ((value) => change((one) => ({ ...one, ...value }))))(last);
        };
        currentTarget.addEventListener('pointermove', go);
        currentTarget.addEventListener('pointerup', end);
        currentTarget.addEventListener('pointercancel', end);
    };
    const moving = (dx: number, dy: number) => ({ x: between(8, place.x + dx, innerWidth - now.width - 8), y: between(8, place.y - dy, innerHeight - now.height - 8) });
    const sizing = (dx: number, dy: number) => ({
        ...(dock !== 'bottom' && { width: between(320, place.width + (dock === 'side' ? -dx : dx), dock === 'side' ? innerWidth * 0.6 : innerWidth - place.x - 8) }),
        ...(dock !== 'side' && { height: between(220, place.height - dy, dock === 'bottom' ? innerHeight * 0.7 : innerHeight - place.y - 8) }),
    });
    const lifting = (_: number, dy: number) => ({ sheet: between(0.15, place.sheet - dy / innerHeight, 0.95) });
    const arrows = (act: (dx: number, dy: number) => Partial<SidePlace>) => (event: React.KeyboardEvent<HTMLElement>) => {
        const step = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
        if (!step || event.target !== event.currentTarget) return;
        event.preventDefault();
        const way = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1;
        change((one) => ({ ...one, ...act(step[0] * way, step[1]) }));
    };
    const width = between(320, now.width, innerWidth - 16);
    const height = between(220, now.height, innerHeight - 16);
    const style = {
        float: { insetInlineStart: `max(${between(8, now.x, innerWidth - width - 8)}px, min(var(--cmdt-menu, 0px) + 8px, 100vw - ${width + 8}px))`, insetBlockEnd: between(8, now.y, innerHeight - height - 8), width, height },
        side: { width: side },
        bottom: { height: low },
        sheet: { height: `${now.sheet * 100}dvh` },
    }[dock];

    return (
        <aside ref={dock === 'bottom' ? below : undefined} aria-label={t('side.title')} className={cn('cmdt-side', `cmdt-side-${dock}`)} style={style} data-pulled={pulled !== null || undefined}>
            {(dock === 'side' || dock === 'bottom') && <style>{`body { --cmdt-room: ${dock === 'side' ? side : low}px }`}</style>}
            {dock === 'sheet' ? (
                <div
                    role='separator'
                    aria-orientation='horizontal'
                    aria-label={t('side.size')}
                    aria-valuenow={Math.round(now.sheet * 100)}
                    tabIndex={0}
                    className='cmdt-grip'
                    onKeyDown={arrows(lifting)}
                    // Pulled down far enough it closes, and opens next time as it was.
                    onPointerDown={pull(lifting, (last) => (last.sheet! < 0.28 ? close() : change((one) => ({ ...one, ...last }))))}
                />
            ) : (
                <div role='separator' aria-orientation={dock === 'side' ? 'vertical' : 'horizontal'} aria-label={t('side.size')} aria-valuenow={Math.round(dock === 'side' ? side : height)} tabIndex={0} className='cmdt-corner' onKeyDown={arrows(sizing)} onPointerDown={pull(sizing)} />
            )}
            <header tabIndex={dock === 'float' ? 0 : undefined} role={dock === 'float' ? 'group' : undefined} aria-label={dock === 'float' ? t('side.move') : undefined} onKeyDown={dock === 'float' ? arrows(moving) : undefined} onPointerDown={dock === 'float' ? pull(moving) : undefined}>
                <span className='cmdt-dot' data-tone={state ? tones[state] : 'off'} aria-hidden />
                <strong>
                    <bdi translate='no'>{name}</bdi>
                </strong>
                <span className='cmdt-state' role='status'>
                    {state && t(`state.${state}`)}
                </span>
                <Power uuid={uuid} state={state} />
                {!sheet && (
                    <>
                        {dock !== 'float' && (
                            <Plain label={t('side.float')} onClick={() => change((one) => ({ ...one, dock: 'float' }))}>
                                <PictureInPicture2 aria-hidden />
                            </Plain>
                        )}
                        {dock !== 'side' && (
                            <Plain label={t('side.dock_side')} onClick={() => change((one) => ({ ...one, dock: 'side' }))}>
                                <PanelRight className='cmdt-turn' aria-hidden />
                            </Plain>
                        )}
                        {dock !== 'bottom' && (
                            <Plain label={t('side.dock_bottom')} onClick={() => change((one) => ({ ...one, dock: 'bottom' }))}>
                                <PanelBottom aria-hidden />
                            </Plain>
                        )}
                    </>
                )}
                <Plain label={t('side.close')} onClick={close}>
                    <Minus aria-hidden />
                </Plain>
            </header>
            <Suspense
                fallback={
                    <div className='cmdt-console cmdt-waits'>
                        <Spinner />
                    </div>
                }
            >
                <Console uuid={uuid} path={path} all={data} state={state} allowed={allowed} small />
            </Suspense>
        </aside>
    );
}

/** Start, restart and stop. What sends people out of the game asks first. */
function Power({ uuid, state }: { uuid: string; state: State | null }) {
    const { t } = useWords();
    const power = useSendServerPower(uuid);
    const [asking, setAsking] = useState<'restart' | 'stop' | 'kill' | null>(null);
    const [start, restart, stop] = [useServerPermission('control.start'), useServerPermission('control.restart'), useServerPermission('control.stop')];
    // A refusal is said by the panel itself.
    const send = (signal: 'start' | 'restart' | 'stop' | 'kill') => void power.mutateAsync({ signal }).catch(() => undefined);
    const ending = state === 'stopping';
    return (
        <span className='cmdt-power'>
            {start && state === 'offline' && (
                <Plain label={t('power.start')} disabled={power.isPending} data-tone='good' onClick={() => send('start')}>
                    <Play aria-hidden />
                </Plain>
            )}
            {restart && state === 'running' && (
                <Plain label={t('power.restart')} disabled={power.isPending} onClick={() => setAsking('restart')}>
                    <RotateCw aria-hidden />
                </Plain>
            )}
            {stop && state !== null && state !== 'offline' && (
                <Plain label={t(ending ? 'power.kill' : 'power.stop')} disabled={power.isPending} data-tone='bad' onClick={() => setAsking(ending ? 'kill' : 'stop')}>
                    {ending ? <Octagon aria-hidden /> : <Square aria-hidden />}
                </Plain>
            )}
            <Dialog open={asking !== null} onClose={() => setAsking(null)} title={asking ? t(`power.${asking}_ask`) : ''}>
                <p ref={mark} className='cmdt-form'>{asking && t(`power.${asking}_help`)}</p>
                <Dialog.Footer>
                    <Button className='cmdt-word' isSecondary color='grey' onClick={() => setAsking(null)}>
                        {t('cancel')}
                    </Button>
                    <Button className='cmdt-word' color='red' onClick={() => (asking && send(asking), setAsking(null))}>
                        {asking && t(`power.${asking}`)}
                    </Button>
                </Dialog.Footer>
            </Dialog>
        </span>
    );
}
