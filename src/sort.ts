import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const moved = (from: readonly number[], id: number, to: number) => {
    const next = from.filter((one) => one !== id);
    next.splice(Math.max(0, Math.min(next.length, to)), 0, id);
    return next;
};

/**
 * Rows of a list that are pulled by a handle, or moved with the arrow keys while the handle has the focus.
 * `children` of the list have to be in the order of `ids`.
 */
export function useSort(list: RefObject<HTMLElement | null>, ids: readonly number[], onSort: (ids: number[]) => void) {
    const [order, setOrder] = useState<readonly number[] | null>(null);
    const [held, setHeld] = useState<number | null>(null);
    /** Where each row was seen last. */
    const before = useRef(new Map<number, number>());
    const now = order ?? ids;
    const key = ids.join();
    useLayoutEffect(() => setOrder(null), [key]);

    // A row that changed its place glides there.
    const shown = now.join();
    useLayoutEffect(() => {
        const after = new Map<number, number>();
        [...(list.current?.children ?? [])].forEach((row, n) => {
            const top = (row as HTMLElement).offsetTop;
            const old = before.current.get(now[n]);
            after.set(now[n], top);
            if (old !== undefined && Math.abs(old - top) > 1 && !still()) row.animate([{ transform: `translateY(${old - top}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' });
        });
        before.current = after;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shown]);

    // While a row is pulled, the page keeps its order and the others only look moved: a row that is taken out and put back loses the finger.
    const down = (id: number) => (event: PointerEvent<HTMLElement>) => {
        const rows = [...(list.current?.children ?? [])] as HTMLElement[];
        const from = now.indexOf(id);
        const row = rows[from];
        if (event.button !== 0 || !row || held !== null) return;
        event.preventDefault();
        const { pointerId, currentTarget: handle } = event;
        handle.focus();
        handle.setPointerCapture(pointerId);
        setHeld(id);
        const start = event.clientY + scrollY;
        const tops = rows.map((one) => one.offsetTop);
        const { offsetHeight: height } = row;
        let to = from;
        let way = 0;
        const go = (next: globalThis.PointerEvent) => {
            if (next.pointerId !== pointerId) return;
            way = Math.max(-tops[from] - height / 2, Math.min(tops[rows.length - 1] - tops[from] + height / 2, next.clientY + scrollY - start));
            row.style.transform = `translateY(${way}px)`;
            const middle = tops[from] + way + height / 2;
            to = rows.filter((one, n) => n !== from && tops[n] + one.offsetHeight / 2 + (n > from ? -height / 2 : height / 2) < middle).length;
            rows.forEach((one, n) => {
                if (n === from) return;
                one.style.transition = still() ? '' : 'transform 160ms ease-out';
                one.style.transform = n > from && n <= to ? `translateY(${-height}px)` : n < from && n >= to ? `translateY(${height}px)` : '';
            });
            if (next.clientY < 60) scrollBy(0, -12);
            else if (next.clientY > innerHeight - 60) scrollBy(0, 12);
        };
        const end = (last: Event) => {
            removeEventListener('pointermove', go);
            removeEventListener('pointerup', end);
            removeEventListener('pointercancel', end);
            rows.forEach((one) => (one.style.transform = one.style.transition = ''));
            setHeld(null);
            // The others stand where they looked to be; only the pulled one still has a small way to go.
            before.current = new Map([[id, tops[from] + way]]);
            if (last.type !== 'pointerup' || to === from) return;
            const next = moved(now, id, to);
            setOrder(next);
            onSort(next);
        };
        addEventListener('pointermove', go);
        addEventListener('pointerup', end);
        addEventListener('pointercancel', end);
    };
    const press = (id: number) => (event: KeyboardEvent<HTMLElement>) => {
        const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
        if (!by || held !== null) return;
        event.preventDefault();
        const next = moved(now, id, now.indexOf(id) + by);
        if (next.join() === now.join()) return;
        const handle = event.currentTarget;
        setOrder(next);
        onSort(next);
        // Taken out and put back by the page, it would lose the focus.
        requestAnimationFrame(() => handle.focus());
    };
    return { order: now, held, handle: (id: number) => ({ onPointerDown: down(id), onKeyDown: press(id) }) };
}
