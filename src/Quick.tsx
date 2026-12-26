import { cn, http, NamedIcon, PanelLink, toast, useCurrentServerRequired } from '@pterodactyl/sdk';
import { useMutation } from '@tanstack/react-query';
import { ExternalLink, Pencil, Search, SquareTerminal } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useRuns, useSecond, type All, type Answer, type Command, type LinkButton, type Run, type Step } from './api';
import Ask from './Ask';
import type { Feed } from './output/feed';
import { apart, useWords } from './words';

/** `crypto.randomUUID` is missing on panels without https. */
const fresh = () => [...crypto.getRandomValues(new Uint8Array(12))].map((one) => one.toString(16).padStart(2, '0')).join('');

/** Pressing a button: at once when nothing has to be said, else through the box that asks. */
export function usePress(path: string) {
    const { t, problem } = useWords();
    const { put, runs } = useRuns(path, undefined);
    /** One number for each press, so that the server never takes the same press twice. */
    const number = useRef('');
    const [asking, setAsking] = useState<Command | null>(null);
    const [sure, setSure] = useState<{ lines: Step[]; danger: boolean } | null>(null);
    const [wrong, setWrong] = useState<{ key: string | null; text: string } | null>(null);
    const act = useMutation({
        // As text: from an object the panel's client drops keys such as "constructor".
        mutationFn: async ({ command, values, sure }: { command: Command; values: Record<string, string>; sure: boolean }) => (await http.post<Answer>(`${path}/${command.id}/run`, JSON.stringify({ values, sure, press: number.current }))).data,
        onSuccess: (answer, { command }) => {
            if ('ask' in answer) {
                setSure({ lines: answer.ask, danger: answer.danger });
                setAsking(command);
                return;
            }
            if (answer.run) put([...runs, answer.run]);
            toast.success(t(answer.run ? 'quick.started' : 'quick.sent', { name: apart(command.name) }));
            setAsking(null);
        },
        onError: (error, { command }) => {
            // Refused: the next press is a new one. Without an answer it stays the same, because the commands may have gone out.
            if ((error as { response?: unknown }).response) number.current = fresh();
            const about = (error as { response?: { data?: { about?: { key?: string } } } }).response?.data?.about;
            if (asking) setWrong({ key: about?.key ?? null, text: problem(error) });
            else toast.error(`${apart(command.name)}: ${problem(error)}`);
        },
    });
    return {
        busy: act.isPending ? act.variables.command.id : null,
        asking,
        sure,
        wrong,
        press: (command: Command) => {
            number.current = fresh();
            setSure(null);
            setWrong(null);
            if (command.fields.length || command.ask || command.danger) setAsking(command);
            else act.mutate({ command, values: {}, sure: false });
        },
        send: (values: Record<string, string>, yes: boolean) => {
            setWrong(null);
            if (asking) act.mutate({ command: asking, values, sure: yes });
        },
        close: () => setAsking(null),
    };
}

interface QuickProps {
    uuid: string;
    path: string;
    /** Missing for people who may not send commands: they only see the links. */
    all: All | undefined;
    links: readonly LinkButton[];
    feed: Feed;
    small: boolean;
    off: boolean;
}

/** From this many buttons on there is a line to search among them. */
const MANY = 12;

/** The own buttons, by group, and the owner's links. */
export function Quick({ uuid, path, all, links, feed, small, off }: QuickProps) {
    const { t } = useWords();
    const editor = { extension: 'commands', screen: 'main', params: { id: useCurrentServerRequired().attributes.identifier } };
    const run = usePress(path);
    const [word, setWord] = useState('');
    const many = !small && (all?.commands.length ?? 0) + links.length > MANY;
    const wanted = many ? word.trim().toLocaleLowerCase() : '';
    const has = (...texts: (string | null)[]) => !wanted || texts.some((text) => text?.toLocaleLowerCase().includes(wanted));
    const groups = useMemo(() => {
        const found = new Map<string, Command[]>();
        if (!all) return [];
        // What the owner gives comes first, then what the team shares, then the person's own.
        for (const scope of ['egg', 'server', 'mine']) for (const one of all.commands) if (one.scope === scope && (scope !== 'mine' || all.can.mine)) found.set(one.section ?? '', [...(found.get(one.section ?? '') ?? []), one]);
        return [...found];
    }, [all]);
    const shown = groups.map(([name, commands]) => [name, commands.filter((one) => has(one.name, one.section, ...one.steps.map((step) => step.run)))] as const).filter(([, commands]) => commands.length);
    const opens = links.filter((one) => has(one.name));
    const mayAdd = !!all && (all.can.mine || all.can.server);
    if (!groups.length && !links.length && (!mayAdd || small)) return null;

    return (
        <div className={cn('cmdt-quick', small && 'cmdt-quick-small')} role='group' aria-label={t('title')}>
            {many && (
                <label className='cmdt-search'>
                    <Search aria-hidden />
                    <input type='search' value={word} aria-label={t('quick.search')} placeholder={t('quick.search')} spellCheck={false} onChange={(event) => setWord(event.target.value)} />
                </label>
            )}
            {groups.length === 0 && mayAdd && !small && (
                <PanelLink destination={editor} className='cmdt-first'>
                    <SquareTerminal aria-hidden />
                    {t('quick.first')}
                </PanelLink>
            )}
            {shown.map(([name, commands]) => (
                <div key={name} className='cmdt-group' role='group' aria-label={name || undefined}>
                    {name && <span translate='no' className='cmdt-group-name'>{name}</span>}
                    {commands.map((command) => (
                        <button key={command.id} type='button' translate='no' className='cmdt-button' data-tone={command.tone} data-busy={run.busy === command.id || undefined} disabled={off || run.busy !== null} aria-label={command.name} aria-description={command.steps.map((step) => step.run).join('\n')} title={command.steps.map((step) => step.run).join('\n')} onClick={() => run.press(command)}>
                            {command.icon && <NamedIcon name={command.icon} aria-hidden />}
                            <bdi translate='no'>{command.name}</bdi>
                        </button>
                    ))}
                </div>
            ))}
            {opens.length > 0 && (
                <div className='cmdt-group' role='group' aria-label={t('quick.links')}>
                    {opens.map((one) => (
                        <a key={one.id} translate='no' className='cmdt-button cmdt-opens' href={one.url} target='_blank' rel='noopener noreferrer' title={one.url}>
                            {one.icon && <NamedIcon name={one.icon} aria-hidden />}
                            <bdi translate='no'>{one.name}</bdi>
                            <ExternalLink aria-hidden />
                        </a>
                    ))}
                </div>
            )}
            {!!wanted && !shown.length && !opens.length && <p className='cmdt-help' role='status'>{t('quick.none')}</p>}
            {groups.length > 0 && mayAdd && !small && (
                <PanelLink destination={editor} className='cmdt-plain cmdt-edit' aria-label={t('quick.edit')} title={t('quick.edit')}>
                    <Pencil aria-hidden />
                </PanelLink>
            )}
            {run.asking && all && <Ask key={run.asking.id} uuid={uuid} command={run.asking} feed={feed} sure={run.sure} wrong={run.wrong} busy={run.busy !== null} onSend={run.send} onClose={run.close} />}
        </div>
    );
}

/** Commands with pauses that are on their way, with the time until the next one. Anybody who may send commands can hold them back. */
export function Waiting({ path, started }: { path: string; started: readonly Run[] | undefined }) {
    const { t, problem, locale } = useWords();
    const { runs, read, put } = useRuns(path, started);
    const busy = runs.some((run) => run.status === 'running');
    useSecond(busy);
    const stop = useMutation({
        mutationFn: async (run: number) => (await http.post<{ runs: Run[] }>(`${path}/runs/${run}/stop`)).data.runs,
        onSuccess: put,
        onError: (error) => toast.error(problem(error)),
    });
    const passed = Math.max(0, (Date.now() - read) / 1000);
    const clock = (left: number) => {
        const seconds = Math.max(0, Math.round(left - passed));
        return seconds < 60 ? new Intl.NumberFormat(locale, { style: 'unit', unit: 'second', unitDisplay: 'short' }).format(seconds) : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    };
    const shown = runs.filter((run) => run.status === 'running' || run.status === 'failed' || run.status === 'stopped');
    if (!shown.length) return null;
    return (
        <ul className='cmdt-waiting'>
            {shown.map((run) => (
                <li key={run.id}>
                    <span aria-hidden className='cmdt-dot' data-tone={run.status === 'running' ? 'warn' : run.status === 'failed' ? 'bad' : 'off'} />
                    <span className='cmdt-waiting-name'>
                        <bdi translate='no'>{run.name}</bdi>
                        <span role='status'>{run.status === 'running' ? t('runs.step', { at: Math.min(run.next + 1, run.count), all: run.count }) : run.status === 'stopped' ? t('runs.stopped', { name: apart(run.note ?? '') }) : t(`stops.${run.note ?? 'node'}`)}</span>
                    </span>
                    {run.status === 'running' && (
                        <>
                            {run.line && <code dir='ltr'>{run.line}</code>}
                            {run.left !== null && <bdi translate='no' className='cmdt-clock'>{clock(run.left)}</bdi>}
                            <button type='button' className='cmdt-hold' disabled={stop.isPending} onClick={() => stop.mutate(run.id)}>
                                {t('runs.stop')}
                            </button>
                        </>
                    )}
                </li>
            ))}
        </ul>
    );
}
