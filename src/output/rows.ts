import type { Line } from './feed';

/** Letters that take two places, one, or none in a console. */
function places(code: number): number {
    if (code < 0x300) return 1;
    if (code <= 0x36f || (code >= 0x200b && code <= 0x200f) || (code >= 0xfe00 && code <= 0xfe0f) || (code >= 0x64b && code <= 0x65f) || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) return 0;
    if ((code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe6f) || (code >= 0xff00 && code <= 0xff60) || (code >= 0xffe0 && code <= 0xffe6) || (code >= 0x1f300 && code <= 0x1faff) || (code >= 0x20000 && code <= 0x3fffd)) return 2;
    return 1;
}

// eslint-disable-next-line no-control-regex
const SIMPLE = /^[\x20-\x7e]*$/;

/** Where the rows of a line begin when `width` letters fit into one. */
export function breaks(text: string, width: number): number[] {
    const found = [0];
    if (text.length <= width / 2 || width < 1) return found;
    if (SIMPLE.test(text)) {
        for (let at = width; at < text.length; at += width) found.push(at);
        return found;
    }
    let used = 0;
    let at = 0;
    for (const letter of text) {
        const size = places(letter.codePointAt(0)!);
        if (used + size > width) {
            found.push(at);
            used = 0;
        }
        used += size;
        at += letter.length;
    }
    return found;
}

/** "joined*game" fits a text that has both, in this order. No patterns that could make the page wait. */
export function fits(text: string, wish: string): boolean {
    let at = 0;
    for (const part of wish.split('*')) {
        const found = text.indexOf(part, at);
        if (found < 0) return false;
        at = found + part.length;
    }
    return true;
}

export interface Shown {
    readonly line: Line;
    readonly breaks: readonly number[];
    /** Rows above it, counted from the first line ever shown. */
    readonly top: number;
}
export interface Hit {
    readonly line: number;
    readonly from: number;
    readonly to: number;
}
export interface Wish {
    width: number;
    /** Lines with one of these are not shown; small letters. */
    hide: readonly string[];
    /** Only warnings and errors. */
    only: boolean;
    find: string;
}

/** Which lines are shown and where, for one console. Only what is new is worked out. */
export class Rows {
    shown: Shown[] = [];
    hits: Hit[] = [];
    /** Lines a pattern keeps out of sight. */
    hidden = 0;
    /** How often the word that is looked for stands in lines that are not shown. */
    missed = 0;
    /** What is not shown, and whether a pattern is the reason. */
    private skipped: { line: Line; pattern: boolean }[] = [];
    private read = 0;
    private from: readonly Line[] = [];
    private wish: Wish = { width: 80, hide: [], only: false, find: '' };

    /** Rows above the first line that is still there. */
    get start(): number {
        return this.shown[0]?.top ?? 0;
    }
    get end(): number {
        const last = this.shown.at(-1);
        return last ? last.top + last.breaks.length : 0;
    }

    update(lines: readonly Line[], wish: Wish): void {
        const other = wish.width !== this.wish.width || wish.only !== this.wish.only || wish.hide.join('\n') !== this.wish.hide.join('\n');
        const searched = wish.find !== this.wish.find;
        if (!other && !searched && lines === this.from) return;
        this.from = lines;
        this.wish = wish;
        const first = lines[0]?.id ?? Infinity;
        if (other) {
            this.shown = [];
            this.hits = [];
            this.read = 0;
            this.skipped = [];
            this.hidden = this.missed = 0;
        } else {
            const old = this.shown.findIndex((one) => one.line.id >= first);
            if (old !== 0) this.shown = old < 0 ? [] : this.shown.slice(old);
            const past = this.hits.findIndex((one) => one.line >= first);
            if (past !== 0 && this.hits.length) this.hits = past < 0 ? [] : this.hits.slice(past);
            const away = this.skipped.findIndex((one) => one.line.id >= first);
            if (away !== 0 && this.skipped.length) {
                const gone = away < 0 ? this.skipped : this.skipped.slice(0, away);
                this.hidden -= gone.filter((one) => one.pattern).length;
                if (!searched) this.missed -= gone.reduce((sum, one) => sum + this.places(one.line).length, 0);
                this.skipped = away < 0 ? [] : this.skipped.slice(away);
            }
        }
        if (searched) {
            this.hits = [];
            this.shown.forEach((one) => this.search(one.line));
            this.missed = wish.find ? this.skipped.reduce((sum, one) => sum + this.places(one.line).length, 0) : 0;
        }
        let top = this.end;
        // New lines are at the end: count back to the first one not seen yet.
        let at = lines.length;
        while (at > 0 && lines[at - 1].id > this.read) at--;
        const fresh: Shown[] = [];
        for (; at < lines.length; at++) {
            const line = lines[at];
            const small = wish.hide.length ? line.plain.toLowerCase() : '';
            const pattern = wish.hide.some((one) => fits(small, one));
            if (pattern || (wish.only && line.level === 0)) {
                this.skipped.push({ line, pattern });
                if (pattern) this.hidden++;
                if (wish.find) this.missed += this.places(line).length;
                continue;
            }
            const one = { line, breaks: breaks(line.plain, wish.width), top };
            top += one.breaks.length;
            fresh.push(one);
            this.search(line);
        }
        if (fresh.length) this.shown = this.shown.concat(fresh);
        this.read = lines.at(-1)?.id ?? this.read;
    }

    /** The line that has this row, as a place in `shown`. */
    at(row: number): number {
        let [low, high] = [0, this.shown.length - 1];
        while (low < high) {
            const middle = (low + high + 1) >> 1;
            if (this.shown[middle].top <= row) low = middle;
            else high = middle - 1;
        }
        return Math.max(0, low);
    }

    /** The row of a letter; -1 when the line is gone. */
    rowOf(id: number, letter: number): number {
        let [low, high] = [0, this.shown.length];
        while (low < high) {
            const middle = (low + high) >> 1;
            if (this.shown[middle].line.id < id) low = middle + 1;
            else high = middle;
        }
        const one = this.shown[low];
        if (!one || one.line.id !== id) return -1;
        return one.top + one.breaks.findLastIndex((at) => at <= letter);
    }

    private search(line: Line): void {
        this.places(line).forEach((at) => this.hits.push({ line: line.id, from: at, to: at + this.wish.find.length }));
    }

    private places(line: Line): number[] {
        const word = this.wish.find.toLowerCase();
        const found: number[] = [];
        if (!word) return found;
        const text = line.plain.toLowerCase();
        for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) found.push(at);
        return found;
    }
}
