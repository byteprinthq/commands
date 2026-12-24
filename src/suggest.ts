/** A command as the files in data/games say it: "whitelist add|remove <player>". */
export type Entry = readonly [use: string, about: string];
export interface Suggestion {
    /** The whole line with this put in. */
    line: string;
    show: string;
    /** The word for what the command does; only for commands, not for values. */
    about: string | null;
}
export interface Hint {
    /** How the command goes on, and which part of it is being typed now. */
    parts: readonly string[];
    now: number;
    about: string;
}

const LONG = new Set(['message', 'reason', 'json', 'password']);
const PEOPLE = new Set(['player', 'target']);
const value = (part: string) => part.match(/^[<[](\w+)[>\]]$/)?.[1];

/** What fits what was typed so far. The last word may be half typed. */
export function suggest(typed: string, entries: readonly Entry[], people: readonly string[], explain: (about: string) => string): { list: Suggestion[]; hint: Hint | null } {
    const slash = typed.startsWith('/') ? '/' : '';
    const words = typed.slice(slash.length).split(' ');
    const last = words.length - 1;
    const half = words[last].toLowerCase();
    const list: Suggestion[] = [];
    const add = (show: string, line: string, about: string | null) => {
        if (!list.some((one) => one.line === line)) list.push({ line, show, about });
    };
    if (last === 0) {
        if (!half) return { list, hint: null };
        const names = [...new Map(entries.map(([use, about]) => [use.split(' ')[0], about] as const).reverse()).entries()].reverse();
        // First what begins like it, then what has it inside, then what is explained with it.
        const ranks = [(name: string) => name.startsWith(half), (name: string) => name.includes(half), (_: string, about: string) => half.length > 2 && explain(about).toLowerCase().includes(half)];
        for (const fit of ranks) for (const [name, about] of names) if (fit(name.toLowerCase(), about)) add(name, slash + name + (entries.some(([use]) => use.startsWith(`${name} `)) ? ' ' : ''), about);
        const exact = names.find(([name]) => name.toLowerCase() === half);
        return { list: list.filter((one) => one.line !== typed).slice(0, 8), hint: exact && list.length === 1 ? hintOf(entries, words, 0) : null };
    }
    const before = slash + words.slice(0, last).join(' ');
    for (const [use] of entries) {
        const parts = use.split(' ');
        if (!agrees(parts, words, last)) continue;
        const part = parts[last];
        if (part === undefined) continue;
        const name = value(part);
        const options = name === undefined ? part.split('|') : PEOPLE.has(name) ? people : [];
        for (const option of options) if (option.toLowerCase().startsWith(half) && option.toLowerCase() !== half) add(option, `${before} ${option}${parts[last + 1] ? ' ' : ''}`, null);
    }
    return { list: list.slice(0, 8), hint: hintOf(entries, words, last) };
}

/** Do the words before the last one fit? A long value takes everything that follows. */
function agrees(parts: readonly string[], words: readonly string[], until: number): boolean {
    for (let i = 0; i < until; i++) {
        const part = parts[i];
        if (part === undefined) return false;
        const name = value(part);
        if (name === undefined ? !part.split('|').some((one) => one.toLowerCase() === words[i].toLowerCase()) : !words[i]) return false;
    }
    return true;
}

function hintOf(entries: readonly Entry[], words: readonly string[], last: number): Hint | null {
    for (const [use, about] of entries) {
        const parts = use.split(' ');
        const long = parts.findIndex((part) => LONG.has(value(part) ?? ''));
        const now = long >= 0 && last > long ? long : last;
        if (!agrees(parts, words, now)) continue;
        if (now < parts.length && (value(parts[now]) !== undefined || parts[now].split('|').some((one) => one.toLowerCase().startsWith(words[now].toLowerCase())))) return { parts, now, about };
    }
    return null;
}
