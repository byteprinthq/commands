import { useCurrentUser } from '@pterodactyl/sdk';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Word } from './output/marks';
import { holdsSecret } from './secret';

/** What a person set for themselves. It stays in this browser. */
const listeners = new Set<() => void>();
const read = new Map<string, { raw: string | null; value: unknown }>();
const heard = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
    if (!listeners.size) addEventListener('storage', heard);
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
        if (!listeners.size) removeEventListener('storage', heard);
    };
};

function get<T>(key: string, usual: T): T {
    let raw: string | null = null;
    try {
        raw = localStorage.getItem(key);
    } catch {
        // Private windows may refuse; then it lasts as long as the page.
        raw = read.get(key)?.raw ?? null;
    }
    const known = read.get(key);
    if (known && known.raw === raw) return known.value as T;
    let value: unknown = usual;
    try {
        const parsed: unknown = raw === null ? usual : JSON.parse(raw);
        const plain = (one: unknown) => typeof one === 'object' && one !== null && !Array.isArray(one);
        if (Array.isArray(usual) ? Array.isArray(parsed) : plain(parsed)) value = Array.isArray(usual) ? parsed : { ...usual, ...(parsed as object) };
    } catch {
        // Somebody else wrote there.
    }
    read.set(key, { raw, value });
    return value as T;
}

function set(key: string, value: unknown): void {
    const raw = JSON.stringify(value);
    try {
        localStorage.setItem(key, raw);
    } catch {
        // Full or refused.
    }
    read.set(key, { raw, value });
    heard();
}

export function useKept<T extends object>(name: string, usual: T): [T, (change: (now: T) => T) => void] {
    const { uuid } = useCurrentUser();
    const key = `cmdt:${uuid.slice(0, 8)}:${name}`;
    const value = useSyncExternalStore(subscribe, () => get(key, usual));
    const change = useCallback((next: (now: T) => T) => set(key, next(get(key, usual))), [key, usual]);
    return useMemo(() => [value, change], [value, change]);
}

export interface Prefs {
    size: number;
    times: boolean;
    hide: string[];
    words: Word[];
    /** The game whose commands are suggested, when the panel guessed wrong; "none" for no suggestions. */
    game: string | null;
    /** The small console on the other pages of a server. */
    side: boolean;
    /** Lines that were sent come back with the arrow keys. */
    remember: boolean;
}
/** Whether the owner of the panel allows the small console at all. */
export const sideOn = { now: true };
const usual: Prefs = { size: 13, times: false, hide: [], words: [], game: null, side: true, remember: true };
export const usePrefs = () => useKept<Prefs>('view', usual);

export interface SidePlace {
    open: boolean;
    dock: 'float' | 'side' | 'bottom';
    /** Distance of the free window from the corner at the end of the line and from below. */
    x: number;
    y: number;
    width: number;
    height: number;
    /** On a phone: the part of the screen the sheet takes. */
    sheet: number;
}
const place: SidePlace = { open: false, dock: 'float', x: 16, y: 16, width: 520, height: 380, sheet: 0.6 };
export const useSidePlace = () => useKept<SidePlace>('side', place);

const none: string[] = [];
const never: Record<string, number> = {};
export const KEEP = 200;
const HISTORY = /^cmdt:([^:]+):history:/;
/** Forgets what people typed on this computer: everybody's at sign-out, or that of all the others. */
export function forgetHistories(except?: string): void {
    try {
        for (const key of Object.keys(localStorage)) if (HISTORY.test(key) && key.match(HISTORY)![1] !== except) localStorage.removeItem(key);
        if (!except) for (const key of Object.keys(localStorage)) if (key.startsWith('cmdt:asked:')) localStorage.removeItem(key);
    } catch {
        // Refused: then nothing was written either.
    }
    for (const key of read.keys()) if (HISTORY.test(key) && key.match(HISTORY)![1] !== except) read.delete(key);
    heard();
}

export function useHistory(server: string) {
    const [prefs] = usePrefs();
    const { uuid } = useCurrentUser();
    const [list, change] = useKept<string[]>(`history:${server}`, none);
    // When each line was sent, beside the list so that what was kept before stays as it is. The name begins the same way: signing out removes both.
    const [times, stamp] = useKept<Record<string, number>>(`history:at:${server}`, never);
    // Somebody whose session simply ran out left theirs behind.
    useEffect(() => forgetHistories(uuid.slice(0, 8)), [uuid]);
    return {
        list,
        times,
        add: (lines: readonly string[]) => {
            const kept = prefs.remember ? lines.filter((line) => !holdsSecret(line)) : [];
            if (!kept.length) return;
            change((now) => [...new Set([...kept.toReversed(), ...now])].slice(0, KEEP));
            // Only lines of the list, so it never grows past it.
            const at = Date.now();
            stamp((now) => Object.fromEntries([...new Set([...kept, ...list])].slice(0, KEEP).map((one) => [one, kept.includes(one) ? at : now[one]]).filter(([, when]) => when !== undefined)));
        },
        /** For what was taken over from the panel's own console nothing says when it was sent. */
        takeOver: (lines: readonly string[]) => {
            const kept = prefs.remember ? lines.filter((line) => !holdsSecret(line)) : [];
            if (kept.length) change((now) => [...new Set([...kept.toReversed(), ...now])].slice(0, KEEP));
        },
        forget: (line: string | null) => {
            change((now) => (line === null ? [] : now.filter((one) => one !== line)));
            stamp((now) => (line === null ? {} : Object.fromEntries(Object.entries(now).filter(([one]) => one !== line))));
        },
    };
}
