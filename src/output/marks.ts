import { parts, type Look } from './ansi';
import type { Line } from './feed';

export const TONES = ['red', 'yellow', 'green', 'cyan', 'blue', 'magenta'] as const;
export type Tone = (typeof TONES)[number];
export interface Word {
    text: string;
    tone: Tone;
}
export interface Piece {
    text: string;
    look: Look;
    word?: Tone;
    href?: string;
    hit?: 'some' | 'this';
}

const LINK = /https?:\/\/[^\s<>"'`\\^{|}]+/g;
interface Mark {
    from: number;
    to: number;
    word?: Tone;
    href?: string;
    hit?: 'some' | 'this';
}

/** Own words, addresses and what was searched for, in one line. */
export function marks(line: Line, words: readonly Word[], find: string, current: { line: number; from: number } | null): Mark[] {
    const found: Mark[] = [];
    const small = line.plain.toLowerCase();
    const every = (word: string, add: (from: number, to: number) => void) => {
        if (!word || small.length !== line.plain.length) return;
        for (let at = small.indexOf(word); at >= 0; at = small.indexOf(word, at + word.length)) add(at, at + word.length);
    };
    for (const { text, tone } of words) every(text.toLowerCase(), (from, to) => found.push({ from, to, word: tone }));
    if (small.includes('http')) {
        for (const link of line.plain.matchAll(LINK)) {
            const href = link[0].replace(/[).,;:!?\]]+$/, '');
            if (URL.canParse(href)) found.push({ from: link.index, to: link.index + href.length, href });
        }
    }
    every(find.toLowerCase(), (from, to) => found.push({ from, to, hit: current?.line === line.id && current.from === from ? 'this' : 'some' }));
    return found;
}

/** The letters from `from` to `to` of a line, cut wherever something about them changes. */
export function pieces(line: Line, all: readonly Mark[], from: number, to: number): Piece[] {
    const colours = parts(line.text);
    const cuts = new Set([from, to]);
    for (const one of [...colours, ...all]) {
        if (one.from > from && one.from < to) cuts.add(one.from);
        if (one.to > from && one.to < to) cuts.add(one.to);
    }
    const places = [...cuts].sort((a, b) => a - b);
    const found: Piece[] = [];
    let colour = 0;
    for (let i = 0; i + 1 < places.length; i++) {
        const at = places[i];
        while (colour < colours.length - 1 && colours[colour].to <= at) colour++;
        const piece: Piece = { text: line.plain.slice(at, places[i + 1]), look: colours[colour]?.look ?? {} };
        for (const mark of all) {
            if (mark.from <= at && mark.to > at) {
                if (mark.word) piece.word = mark.word;
                if (mark.href) piece.href = mark.href;
                if (mark.hit) piece.hit = mark.hit;
            }
        }
        found.push(piece);
    }
    return found;
}
