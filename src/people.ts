import type { Line } from './output/feed';

/** Do the lines tell everybody who is there? Only when the start of the server or an answer to "list" is among them. */
export const complete = (lines: readonly Line[]): boolean => lines.some(({ plain }) => /: Starting minecraft server|There are \d+ of a max(?: of)? \d+ players online:/i.test(plain));

/** Names that came and did not leave again, as far as the lines in the console go. Minecraft says it like this. */
export function present(lines: readonly Line[]): string[] {
    const here = new Set<string>();
    for (const { plain } of lines) {
        if (!plain.includes('joined') && !plain.includes('left') && !plain.includes('online')) continue;
        // Right after the head of the line, or a player could write the same words into the chat. Minecraft 26.4 puts "System chat: " between.
        const moved = plain.match(/^(?:\[[^\]]*\] ?)+: (?:System chat: )?([\w.*-]{1,32}) (joined|left) the game$/);
        if (moved) {
            if (moved[2] === 'joined') here.add(moved[1]);
            else here.delete(moved[1]);
            continue;
        }
        const list = plain.match(/There are \d+ of a max(?: of)? \d+ players online: ?(.*)$/);
        if (list) {
            here.clear();
            for (const name of list[1].split(/, ?/)) if (/^[\w.*-]{1,32}$/.test(name)) here.add(name);
        }
    }
    return [...here];
}
