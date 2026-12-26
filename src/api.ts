import { http, serverResourcesQueryOptions, useServerWebsocketEvent } from '@pterodactyl/sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import type { Feed } from './output/feed';
import { complete, present } from './people';
import type { Entry } from './suggest';

export type Scope = 'mine' | 'server' | 'egg';
export type FieldType = 'text' | 'number' | 'choice' | 'player';
export const FIELD_TYPES: readonly FieldType[] = ['text', 'number', 'choice', 'player'];
export const TONES = ['plain', 'accent', 'good', 'warn', 'bad'] as const;
export interface Step {
    run: string;
    /** Seconds before it. */
    wait: number;
}
export interface Field {
    key: string;
    label: string;
    type: FieldType;
    need: boolean;
    /** The answer is covered, and nobody writes it down. */
    secret?: boolean;
    usual: string | null;
    min: number | null;
    max: number | null;
    choices: string[];
}
export interface Definition {
    name: string;
    icon: string | null;
    tone: (typeof TONES)[number];
    section: string | null;
    ask: boolean;
    steps: Step[];
    fields: Field[];
}
export interface Command extends Definition {
    id: number;
    scope: Scope;
    danger: boolean;
}
export interface Run {
    id: number;
    name: string;
    by: string;
    next: number;
    count: number;
    line: string | null;
    status: 'running' | 'done' | 'stopped' | 'failed';
    note: string | null;
    left: number | null;
}
export interface All {
    game: string | null;
    can: { run: boolean; mine: boolean; server: boolean; egg?: boolean };
    commands: Command[];
    runs: Run[];
    /** How many own commands the server's plan has room for (0: no limit), and how many there are. */
    most?: number;
    used?: number;
}
/** A button of the panel's owner, with this server's values already in its address. */
export interface LinkButton {
    id: number;
    name: string;
    icon: string | null;
    url: string;
}
export type Answer = { sent: number; run?: Run } | { ask: Step[]; danger: boolean };

export const serverPath = (uuid: string) => `/api/client/servers/${uuid}/extensions/commands`;
export const eggPath = (egg: number) => `/api/admin/extensions/commands/eggs/${egg}`;

export const useCommands = (path: string, enabled = true) => useQuery({ queryKey: ['ext', 'commands', path], queryFn: async () => (await http.get<All>(path)).data, enabled, staleTime: 30_000 });

/** Several commands with pauses, on their way. Asked for often only while there are some. */
export function useRuns(path: string, started: readonly Run[] | undefined) {
    const client = useQueryClient();
    const key = ['ext', 'commands', path, 'runs'];
    const { data, dataUpdatedAt } = useQuery({
        queryKey: key,
        queryFn: async () => (await http.get<{ runs: Run[] }>(`${path}/runs`)).data.runs,
        initialData: started ? [...started] : undefined,
        enabled: started !== undefined,
        staleTime: 30_000,
        refetchInterval: ({ state }) => (state.data?.some((run) => run.status === 'running') ? 3000 : false),
    });
    return {
        runs: data ?? [],
        read: dataUpdatedAt,
        put: (runs: Run[]) => client.setQueryData(key, runs),
        again: () => client.invalidateQueries({ queryKey: key }),
    };
}

export interface GameFile {
    danger: string[];
    commands: Entry[];
    sets: { name: string; icon: string; tone: Definition['tone']; section: string; ask?: boolean; steps: Step[]; fields: (Partial<Field> & { key: string; type: FieldType })[] }[];
}
const files: Record<string, () => Promise<{ default: unknown }>> = {
    minecraft: () => import('../data/games/minecraft.json'),
    rust: () => import('../data/games/rust.json'),
    source: () => import('../data/games/source.json'),
    cs2: () => import('../data/games/cs2.json'),
    tshock: () => import('../data/games/tshock.json'),
    fivem: () => import('../data/games/fivem.json'),
    bedrock: () => import('../data/games/bedrock.json'),
    palworld: () => import('../data/games/palworld.json'),
    ark: () => import('../data/games/ark.json'),
};
export const GAMES = Object.keys(files);
export const useGame = (id: string | null | undefined) =>
    useQuery({ queryKey: ['ext', 'commands', 'game', id], queryFn: async () => (await files[id!]()).default as GameFile, enabled: !!id && id in files, staleTime: Infinity, gcTime: Infinity }).data;

export type State = 'running' | 'starting' | 'stopping' | 'offline';
/** Is it running? The panel keeps this answer fresh from its own connection. */
export function usePowerState(uuid: string): State | null {
    const { data } = useQuery({ ...serverResourcesQueryOptions(uuid), staleTime: 20_000 });
    const [live, setLive] = useState<string | null>(null);
    useServerWebsocketEvent('status', setLive);
    return ((live ?? data?.attributes.current_state) as State | undefined) ?? null;
}

/**
 * Who plays right now. What the console said is enough when it goes back far enough. Otherwise the Players extension is asked,
 * at most once a minute, because it may have to send "list" to the server; that question and its answer are kept out of the output.
 */
export function usePeople(uuid: string, wanted: boolean, feed: Feed, locale: string): string[] {
    const [ask] = useState(() => wanted && !complete(feed.lines));
    const { data } = useQuery({
        queryKey: ['ext', 'commands', 'people', uuid],
        queryFn: async () => {
            feed.ask(20);
            try {
                return (await http.get<{ online?: { names?: string[] } }>(`/api/client/servers/${uuid}/extensions/players`)).data.online?.names ?? [];
            } catch {
                return [];
            } finally {
                // The lines may arrive a little after the answer.
                feed.ask(2);
            }
        },
        enabled: ask,
        staleTime: 60_000,
        gcTime: 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: false,
    });
    return wanted ? [...new Set([...(data ?? []), ...present(feed.lines)])].sort((a, b) => a.localeCompare(b, locale)) : [];
}

/** Seconds that count down on the page between two answers of the server. */
export function useSecond(on: boolean): void {
    const [, tick] = useState(0);
    const next = useCallback(() => tick((n) => n + 1), []);
    useEffect(() => {
        if (!on) return;
        const timer = setInterval(next, 1000);
        return () => clearInterval(timer);
    }, [on, next]);
}
