import always from '../data/always.json';
import type { GameFile } from './api';

/** Does this line send people away or change what cannot be undone? php/Game.php decides when it is sent; this only says it beforehand. */
export function dangerous(line: string, game: Pick<GameFile, 'danger'>): boolean {
    const small = line
        .replace(/\p{Cf}+/gu, '')
        .replace(/[\p{Z}\s]+/gu, ' ')
        .replace(/^[\s/"]+/, '')
        .replace(/^(?:[a-z0-9_-]+:|global\.)/i, '')
        .toLowerCase();
    return [...always, ...game.danger].some((word) => small === word || small.startsWith(`${word} `));
}
