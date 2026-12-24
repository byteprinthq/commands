/** Colours a console sends as codes in its text. Everything else it can send (moving the cursor, titles) is left out. */

// eslint-disable-next-line no-control-regex
const CODES = /\x1b\[([0-9;:?]*)[ -/]*([@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[@-_]?|[\x00-\x08\x0a-\x1f\x7f]/g;

/** What was written over itself with a carriage return, like a progress bar, counts in its last form. Tabs become spaces. */
export function tidy(raw: string): string {
    let text = raw.replace(/[\r\n]+$/, '');
    const back = text.lastIndexOf('\r');
    if (back >= 0) text = text.slice(back + 1);
    return text.includes('\t') ? text.replaceAll('\t', '    ') : text;
}

export const plain = (text: string): string => (/[\x00-\x1f\x7f]/.test(text) ? text.replace(CODES, '') : text);

export interface Look {
    color?: string;
    back?: string;
    bold?: boolean;
    dim?: boolean;
    italic?: boolean;
    under?: boolean;
    strike?: boolean;
    turned?: boolean;
}
export interface Part {
    from: number;
    to: number;
    look: Look;
}

const names = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
const named = (n: number) => `var(--terminal-ansi-${n > 7 ? 'bright-' : ''}${names[n % 8]})`;
const levels = [0, 95, 135, 175, 215, 255];
const wide = (n: number): string => {
    if (n < 16) return named(n);
    if (n > 231) return `rgb(${Array(3).fill(8 + (n - 232) * 10).join(' ')})`;
    const at = n - 16;
    return `rgb(${levels[Math.floor(at / 36)]} ${levels[Math.floor(at / 6) % 6]} ${levels[at % 6]})`;
};
const byte = (n: number | undefined) => Math.min(255, Math.max(0, n || 0));

function apply(look: Look, codes: string): Look {
    let next = { ...look };
    const list = codes.split(/[;:]/).map(Number);
    for (let i = 0; i < list.length; i++) {
        const code = list[i];
        if (!code) next = {};
        else if (code === 1) next.bold = true;
        else if (code === 2) next.dim = true;
        else if (code === 3) next.italic = true;
        else if (code === 4) next.under = true;
        else if (code === 7) next.turned = true;
        else if (code === 9) next.strike = true;
        else if (code === 22) next.bold = next.dim = undefined;
        else if (code === 23) next.italic = undefined;
        else if (code === 24) next.under = undefined;
        else if (code === 27) next.turned = undefined;
        else if (code === 29) next.strike = undefined;
        else if (code >= 30 && code <= 37) next.color = named(code - 30);
        else if (code >= 90 && code <= 97) next.color = named(code - 82);
        else if (code === 39) next.color = undefined;
        else if (code >= 40 && code <= 47) next.back = named(code - 40);
        else if (code >= 100 && code <= 107) next.back = named(code - 92);
        else if (code === 49) next.back = undefined;
        else if (code === 38 || code === 48) {
            const color = list[i + 1] === 5 ? wide(byte(list[i + 2])) : list[i + 1] === 2 ? `rgb(${byte(list[i + 2])} ${byte(list[i + 3])} ${byte(list[i + 4])})` : undefined;
            i += list[i + 1] === 5 ? 2 : list[i + 1] === 2 ? 4 : 0;
            next[code === 38 ? 'color' : 'back'] = color;
        }
    }
    return next;
}

/** Where each colour begins and ends, counted in the letters of `plain`. */
export function parts(text: string): Part[] {
    const found: Part[] = [];
    let look: Look = {};
    let read = 0;
    let at = 0;
    const take = (to: number) => {
        if (to > read) found.push({ from: at, to: (at += to - read), look });
    };
    for (const code of text.matchAll(CODES)) {
        take(code.index);
        read = code.index + code[0].length;
        if (code[2] === 'm') look = apply(look, code[1] ?? '');
    }
    take(text.length);
    return found;
}
