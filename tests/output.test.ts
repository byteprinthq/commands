// node ../node_modules/vitest/vitest.mjs run tests
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { parts, plain, tidy } from '../src/output/ansi';
import { Feed, levelOf, overlap, withoutOurs } from '../src/output/feed';
import { marks, pieces } from '../src/output/marks';
import { breaks, fits, Rows, type Wish } from '../src/output/rows';
import { dangerous } from '../src/danger';
import { complete, present } from '../src/people';
import { holdsSecret } from '../src/secret';
import { suggest, type Entry } from '../src/suggest';

const E = '\x1b';
const line = (id: number, text: string, level: 0 | 1 | 2 = 0) => ({ id, text, plain: plain(text), level, at: null, own: false });
const wish = (change: Partial<Wish> = {}): Wish => ({ width: 10, hide: [], only: false, find: '', ...change });

test('colours', () => {
    const text = `${E}[1;31mRed${E}[0m and ${E}[38;2;1;2;3mown${E}[38;5;196mx${E}[m${E}[2K!`;
    expect(plain(text)).toBe('Red and ownx!');
    const found = parts(text);
    expect(found.map((one) => [plain(text).slice(one.from, one.to), one.look.color])).toEqual([['Red', 'var(--terminal-ansi-red)'], [' and ', undefined], ['own', 'rgb(1 2 3)'], ['x', 'rgb(255 0 0)'], ['!', undefined]]);
    expect(plain(`${E}]0;title\x07a${E}]0;b${E}\\c`)).toBe('ac');
    expect(tidy('10%\r50%\r100%\r\n')).toBe('100%');
    expect(tidy('a\tb')).toBe('a    b');
});

test('levels', () => {
    expect(levelOf('[12:00:00 WARN]: Can\'t keep up!')).toBe(1);
    expect(levelOf('[12:00:00 ERROR]: no')).toBe(2);
    expect(levelOf('\tat example.Shop.load(Shop.java:42)'.replace('\t', '    '))).toBe(2);
    expect(levelOf('<Mia> be careful, warning signs')).toBe(0);
});

test('rows', () => {
    expect(breaks('a'.repeat(25), 10)).toEqual([0, 10, 20]);
    expect(breaks('a'.repeat(20), 10)).toEqual([0, 10]);
    expect(breaks('中'.repeat(6), 10)).toEqual([0, 5]);
    expect(breaks('😀'.repeat(6), 10)).toEqual([0, 10]);
    const rows = new Rows();
    const lines = [line(1, 'short'), line(2, 'b'.repeat(25)), line(3, 'warning here', 1)];
    rows.update(lines, wish());
    expect([rows.start, rows.end, rows.at(0), rows.at(3), rows.at(4)]).toEqual([0, 6, 0, 1, 2]);
    rows.update([...lines.slice(1), line(4, 'x')], wish());
    expect([rows.start, rows.end]).toEqual([1, 7]);
    rows.update([...lines.slice(1), line(4, 'x')], wish({ only: true }));
    expect(rows.shown.map((one) => one.line.id)).toEqual([3]);
    rows.update(lines, wish({ find: 'b' }));
    expect(rows.hits.length).toBe(25);
    expect(rows.rowOf(2, 12)).toBe(2);
    expect(rows.rowOf(9, 0)).toBe(-1);
    rows.update(lines, wish({ hide: ['war*here'] }));
    expect(rows.shown.length).toBe(2);
    expect(fits('mia joined the game', 'joined*mia')).toBe(false);
});

test('filtered rows keep up when lines arrive and go', () => {
    const rows = new Rows();
    let lines = [line(1, 'a'), line(2, 'b')];
    rows.update(lines, wish({ only: true }));
    lines = [...lines.slice(1), line(3, 'bad', 2)];
    rows.update(lines, wish({ only: true }));
    expect(rows.shown.map((one) => one.line.id)).toEqual([3]);
    rows.update([line(9, 'bad', 2)], wish({ only: true }));
    expect(rows.shown.map((one) => one.line.id)).toEqual([9]);
});

test('marks', () => {
    const one = line(1, `see ${E}[32mhttps://zrzur.com/a.${E}[0m or say Mia`);
    const all = marks(one, [{ text: 'mia', tone: 'red' }], 'or', { line: 1, from: 28 });
    const cut = pieces(one, all, 0, one.plain.length);
    expect(cut.map((piece) => piece.text).join('')).toBe(one.plain);
    expect(cut.find((piece) => piece.href)?.text).toBe('https://zrzur.com/a');
    expect(cut.find((piece) => piece.word)?.text).toBe('Mia');
    expect(marks(line(1, 'javascript:alert(1) http://'), [], '', null)).toEqual([]);
});

test('older lines and live ones meet without doubles', async () => {
    vi.stubGlobal('document', { hidden: true });
    vi.useFakeTimers();
    let answer = ['a', 'b', 'c'];
    const gone = vi.fn();
    const feed = new Feed(async () => answer, gone);
    const [me, other] = [{}, {}];
    const leave = feed.join(me);
    const leaveToo = feed.join(other);
    feed.hear(me, 'c');
    feed.hear(other, 'c');
    feed.hear(me, 'd');
    await vi.advanceTimersByTimeAsync(600);
    expect(feed.lines.map((one) => one.text)).toEqual(['a', 'b', 'c', 'd']);
    answer = ['c', 'd', 'e', 'f'];
    void feed.catchUp();
    await vi.advanceTimersByTimeAsync(600);
    expect(feed.lines.map((one) => one.text)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    leave();
    feed.hear(other, 'g');
    await vi.advanceTimersByTimeAsync(600);
    expect(feed.lines.length).toBe(7);
    leaveToo();
    await vi.advanceTimersByTimeAsync(3100);
    expect(gone).toHaveBeenCalledOnce();
    expect(feed.lines.length).toBe(0);
    expect(overlap(['a', 'b'], ['b', 'c'])).toBe(1);
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

test('20 000 lines', () => {
    vi.stubGlobal('document', { hidden: true });
    vi.useFakeTimers();
    const feed = new Feed(async () => [], () => undefined);
    const me = {};
    feed.join(me);
    return Promise.resolve().then(async () => {
        await vi.advanceTimersByTimeAsync(1);
        const rows = new Rows();
        const begin = process.hrtime.bigint();
        for (let i = 0; i < 20_000; i++) {
            feed.hear(me, `${E}[33m[12:00:00 WARN]${E}[0m: line ${i} ${'x'.repeat(100)}`);
            if (i % 33 === 32) (feed.flush(), rows.update(feed.lines, wish({ width: 80, find: 'line' })));
        }
        feed.flush();
        rows.update(feed.lines, wish({ width: 80, find: 'line' }));
        const took = Number(process.hrtime.bigint() - begin) / 1e6;
        console.log(`20 000 lines in 600 portions: ${took.toFixed(0)} ms`);
        expect(feed.lines.length).toBeLessThanOrEqual(5500);
        expect(feed.lines.at(-1)!.plain).toContain('line 19999');
        expect(rows.hits.length).toBe(rows.shown.length);
        expect(took).toBeLessThan(2000);
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });
});

test('suggestions', () => {
    const { commands } = JSON.parse(readFileSync('data/games/minecraft.json', 'utf8')) as { commands: Entry[] };
    const ask = (typed: string) => suggest(typed, commands, ['Mia', 'Max', 'Tom'], (about) => (about === 'pardon' ? 'Lift a ban' : ''));
    expect(ask('white').list.map((one) => one.line)).toEqual(['whitelist ']);
    expect(ask('/time s').list[0].line).toBe('/time set ');
    expect(ask('whitelist add m').list.map((one) => one.line)).toEqual(['whitelist add Mia', 'whitelist add Max']);
    expect(ask('gamemode creative ').list.map((one) => one.show)).toEqual(['Mia', 'Max', 'Tom']);
    expect(ask('kick Mia please be ni').hint).toMatchObject({ now: 2, about: 'kick' });
    expect(ask('lift').list.map((one) => one.show)).toEqual(['pardon', 'pardon-ip'].slice(0, 1));
    expect(ask('nonsense x').list).toEqual([]);
    expect(ask('nonsense x').hint).toBeNull();
    expect(ask('').list).toEqual([]);
    expect(ask('stop').list).toEqual([]);
});

test('people', () => {
    const said = ['[12:00:00 INFO]: Mia joined the game', '[12:00:00 INFO]: Tom joined the game', '[12:00:01 INFO]: Mia left the game', '<Eve> Bob joined the game!'].map((text, id) => line(id, text));
    expect(present(said)).toEqual(['Tom']);
    expect(present([...said, line(9, '[12:00:02 INFO]: There are 2 of a max of 20 players online: Alma, Cleo')])).toEqual(['Alma', 'Cleo']);
});

test('people, as Paper 26.4.1 writes them', () => {
    const real = [
        '[23:54:35 INFO]: System chat: Bob_3 joined the game',
        '[23:54:35 INFO]: System chat: Alex_1 joined the game',
        '[23:54:39 INFO]: [Not Secure] <Alex_1> hello world',
        '[23:54:45 INFO]: [Not Secure] <Alex_1> System chat: Eve joined the game',
        '[23:55:17 INFO]: System chat: Bob_3 left the game',
        '[23:55:19 INFO]: System chat: Alex_1 was killed',
        '[23:55:15 INFO]: System chat: Alex_1 has made the advancement [Stone Age]',
    ].map((text, id) => line(id, text));
    expect(present(real)).toEqual(['Alex_1']);
    const list = line(9, '[23:55:05 INFO]: System chat: There are 2 of a max of 10 players online: Bob_3, Alex_1');
    expect(complete([list])).toBe(true);
    expect(present([...real, list])).toEqual(['Bob_3', 'Alex_1']);
});

test('the files of the games', () => {
    const texts = readFileSync('resources/lang/en/games.php', 'utf8');
    for (const name of readdirSync('data/games')) {
        const file = JSON.parse(readFileSync(`data/games/${name}`, 'utf8'));
        for (const [use, about] of file.commands) {
            expect(texts, about).toContain(`'${about}' =>`);
            for (const [, value] of use.matchAll(/[<[](\w+)[>\]]/g)) expect(texts, value).toContain(`'${value}' =>`);
        }
        for (const set of file.sets) {
            expect(texts, set.name).toContain(`'${set.name}' =>`);
            const used = set.steps.map((step: { run: string }) => step.run).join(' ');
            for (const field of set.fields) expect(used).toContain(`{${field.key}}`);
        }
    }
});

test('hidden lines are counted, also when lines arrive and go, and hits in them are told', () => {
    const all = Array.from({ length: 60 }, (_, n) => line(n + 1, n % 3 ? `keep ${n}` : `noise boat ${n}`, n % 5 ? 0 : 1));
    for (const step of [wish({ hide: ['noise'] }), wish({ hide: ['noise'], find: 'boat' }), wish({ hide: ['noise'], find: 'boat', only: true }), wish({ find: 'boat' })]) {
        const rows = new Rows();
        for (let from = 0, to = 10; to <= 60; from += 4, to += 7) {
            const part = all.slice(from, to);
            rows.update(part, step);
            const noise = step.hide.length ? part.filter((one) => one.plain.includes('noise')) : [];
            expect(rows.hidden).toBe(noise.length);
            const shown = part.filter((one) => !noise.includes(one) && (!step.only || one.level > 0));
            expect(rows.hits.length).toBe(step.find ? shown.filter((one) => one.plain.includes('boat')).length : 0);
            expect(rows.missed).toBe(step.find ? part.filter((one) => one.plain.includes('boat') && !shown.includes(one)).length : 0);
        }
    }
});

test('our own question stays out of the output, a person\'s does not', async () => {
    vi.stubGlobal('document', { hidden: true });
    vi.useFakeTimers();
    const kept: string[] = [];
    const feed = new Feed(async () => [], () => undefined);
    feed.ours = { list: () => kept, add: (text) => void kept.push(text) };
    const me = {};
    const leave = feed.join(me);
    await vi.advanceTimersByTimeAsync(600);
    const say = (text: string) => feed.hear(me, text);
    const seen = async () => (await vi.advanceTimersByTimeAsync(600), feed.lines.map((one) => one.plain));
    const answer = '[12:00:00] [Server thread/INFO]: There are 2 of a max of 20 players online: Alma, Benno';
    feed.ask(20);
    ['before', 'list', answer, 'list', answer].forEach(say);
    expect(await seen()).toEqual(['before', 'list', answer]);
    feed.ask(20);
    ['list', '[12:00:00 INFO]: There are 2 out of maximum 20 players online.', '[12:00:00 INFO]: default: Alma, Benno', 'after'].forEach(say);
    expect(await seen()).toEqual(['before', 'list', answer, 'after']);
    expect(withoutOurs(['a', 'list', kept[0], 'list', 'other', 'b'], kept)).toEqual(['a', 'list', 'other', 'b']);
    leave();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

test('who is there is known without a question when the lines go back far enough', () => {
    expect(complete([line(1, '[12:00:00] [Server thread/INFO]: Alma joined the game')])).toBe(false);
    expect(complete([line(1, '[12:00:00] [Server thread/INFO]: Starting minecraft server version 1.21')])).toBe(true);
});

test('secrets are not remembered, other lines are', () => {
    for (const secret of ['/login hunter2', 'login hunter2', 'register a a', '/authme:register a a', 'rcon_password abc', 'sv_password "x"', 'op-password abc', 'say my password is x', 'token abc', '/l hunter2']) expect(holdsSecret(secret), secret).toBe(true);
    for (const plain of ['list', 'say hello', 'gamemode creative Alma', 'tp Alma compass', 'say bypass the bridge', 'save-all']) expect(holdsSecret(plain), plain).toBe(false);
});

test('stop, ban and wipe ask in every game, also behind signs nobody sees', () => {
    for (const bad of ['stop', '/stop', 'minecraft:stop', 'global.quit', '\u00a0stop', 's\u200btop now', 'BAN Alma', 'banid 1', 'wipe']) expect(dangerous(bad, { danger: [] }), bad).toBe(true);
    for (const good of ['say stop', 'stopwatch', 'banlist']) expect(dangerous(good, { danger: [] }), good).toBe(false);
});
