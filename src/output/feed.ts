import { plain, tidy } from './ansi';

/** 0: usual, 1: warning, 2: error. */
export type Level = 0 | 1 | 2;
export interface Line {
    readonly id: number;
    /** With its colour codes. */
    readonly text: string;
    readonly plain: string;
    readonly level: Level;
    /** When it came; nothing for lines from before the page was open. */
    readonly at: number | null;
    /** Said by the panel or the node, not by the game. */
    readonly own: boolean;
}

const BAD = /\b(?:ERROR|SEVERE|FATAL|CRITICAL)\b|\bError:|\bException\b|^\s+at .+\(.*\)|^Caused by: |^\s*\.\.\. \d+ more$/;
const WARN = /\bWARN(?:ING)?\b|\bWarning:/;
export const levelOf = (text: string): Level => (BAD.test(text) ? 2 : WARN.test(text) ? 1 : 0);

/** How many lines at the end of `a` are the ones `b` begins with. */
export function overlap(a: readonly string[], b: readonly string[]): number {
    for (let size = Math.min(a.length, b.length); size > 0; size--) {
        let same = true;
        for (let i = 0; same && i < size; i++) same = a[a.length - size + i] === b[i];
        if (same) return size;
    }
    return 0;
}

interface Quiet {
    list: () => readonly string[];
    add: (text: string) => void;
}
const ASKED = /^>?\s*list$/;
const LIST = /There are \d+\D+\d+.*(?:online|players)/i;
/** The last lines come from the node with our questions in them. An answer begins with its time, so it is found again. */
export function withoutOurs(lines: readonly string[], ours: readonly string[]): string[] {
    if (!ours.length) return [...lines];
    const away = new Set<number>();
    lines.forEach((line, n) => {
        if (!ours.includes(plain(line).trim())) return;
        away.add(n);
        for (let at = n - 1; at >= Math.max(0, n - 8); at--) {
            if (ASKED.test(plain(lines[at]).trim()) && !away.has(at)) {
                away.add(at);
                break;
            }
        }
    });
    return lines.filter((_, n) => !away.has(n));
}

type Waiting = readonly [text: string, at: number | null, own: boolean, level?: Level];

/**
 * The last lines of one server, shared by the console and the small console: the panel has one connection, and both listen to it.
 * What arrives is taken over once a frame, however much it is.
 */
export class Feed {
    lines: Line[] = [];
    /** Rises with every change. */
    version = 0;
    max = 5000;
    /** What is typed and not sent yet, the same in both consoles. */
    draft = '';
    /** What the node said last about the server. */
    state: string | null = null;
    private id = 0;
    /** Until when an answer to our own question is kept out of the output, and whether names may follow on a line of their own. */
    private asked = { until: 0, more: false };
    /** Answers to our own questions, so that they stay away when the last lines are read again. */
    ours: Quiet = { list: () => [], add: () => undefined };
    private waiting: Waiting[] = [];
    /** Lines that arrive while older ones are being asked for. */
    private held: string[] | null = null;
    private frame: number | ReturnType<typeof setTimeout> | null = null;
    private readonly listeners = new Set<() => void>();
    private readonly here = new Set<object>();
    private stopped: ReturnType<typeof setTimeout> | null = null;

    constructor(
        private readonly older: () => Promise<readonly string[]>,
        private readonly gone: () => void
    ) {}

    /** Somebody listens to the connection. Of several, only the first one's lines are taken. */
    join(me: object): () => void {
        const first = this.here.size === 0 && this.stopped === null;
        if (this.stopped !== null) clearTimeout(this.stopped);
        this.stopped = null;
        this.here.add(me);
        if (first) void this.catchUp();
        return () => {
            this.here.delete(me);
            // From one page to the next both are away for a moment.
            if (this.here.size === 0) this.stopped = setTimeout(() => this.end(), 3000);
        };
    }

    hear(me: object, text: string, own = false, level?: Level): void {
        if (this.here.values().next().value !== me) return;
        if (!own && this.quiet(text)) return;
        if (this.held && !own) this.held.push(text);
        else this.take([text, Date.now(), own, level]);
    }

    /** Asks for the last lines: in the beginning, and after the connection was away. */
    async catchUp(): Promise<void> {
        if (this.held) return;
        this.held = [];
        const before = await this.older().catch(() => []);
        const held = this.held ?? [];
        this.held = null;
        const now = Date.now();
        const clean = withoutOurs(before.map(tidy), this.ours.list());
        const known = [...this.lines.filter((line) => !line.own).map((line) => line.text), ...this.waiting.filter((one) => !one[2]).map((one) => tidy(one[0]))].slice(-clean.length || undefined);
        clean.slice(overlap(known, clean)).forEach((text, n, fresh) => n < fresh.length - overlap(fresh, held.map(tidy)) && this.take([text, null, false]));
        held.forEach((text) => this.take([text, now, false]));
    }

    /** This extension asks the server who is there. Nobody typed that, so neither question nor answer is shown. */
    ask(seconds: number): void {
        this.asked = { until: Date.now() + seconds * 1000, more: false };
    }
    private quiet(raw: string): boolean {
        if (Date.now() > this.asked.until) return false;
        const text = plain(tidy(raw)).trim();
        if (this.asked.more) {
            this.asked.until = 0;
            // Some plugins write the names on a line of their own.
            return /: [\w.*\[\] -]+(, ?[\w.*\[\] -]+)*$/.test(text) && this.keep(text);
        }
        if (ASKED.test(text)) return true;
        if (!LIST.test(text)) return false;
        this.asked.more = /[.:]$/.test(text) && !/\b0\b/.test(text);
        if (!this.asked.more) this.asked.until = 0;
        return this.keep(text);
    }
    private keep(text: string): true {
        this.ours.add(text);
        return true;
    }

    clear(): void {
        this.waiting = [];
        this.lines = [];
        this.changed();
    }

    readonly subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    private take(one: Waiting): void {
        this.waiting.push(one);
        // More than fits is never shown, so it is not kept either.
        if (this.waiting.length > 2 * this.max) this.waiting.splice(0, this.waiting.length - this.max);
        // A page in the background gets no frames.
        this.frame ??= document.hidden ? setTimeout(this.flush, 500) : requestAnimationFrame(this.flush);
    }

    readonly flush = (): void => {
        this.frame = null;
        const fresh = this.waiting.slice(-this.max).map(([raw, at, own, level]): Line => {
            const text = tidy(raw);
            const clean = plain(text);
            return { id: ++this.id, text, plain: clean, level: level ?? levelOf(clean), at, own };
        });
        this.waiting = [];
        if (!fresh.length) return;
        // Lines are thrown away in portions, so that not every frame moves thousands.
        const all = this.lines.concat(fresh);
        this.lines = all.length > this.max * 1.1 ? all.slice(-this.max) : all;
        this.changed();
    };

    private changed(): void {
        this.version++;
        for (const listener of this.listeners) listener();
    }

    private end(): void {
        if (typeof this.frame === 'number') cancelAnimationFrame(this.frame);
        if (this.frame !== null) clearTimeout(this.frame as ReturnType<typeof setTimeout>);
        this.frame = null;
        this.waiting = [];
        this.lines = [];
        this.gone();
    }
}
