import { http, useServerWebsocketEvent } from '@pterodactyl/sdk';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useWords } from '../words';
import { Feed, type Level } from './feed';

/** The answers this browser asked for itself, in any tab. */
function quiet(uuid: string): Feed['ours'] {
    const key = `cmdt:asked:${uuid}`;
    let list: string[] = [];
    try {
        list = JSON.parse(localStorage.getItem(key) ?? '[]') as string[];
    } catch {
        // Private windows may refuse; then it lasts as long as the page.
    }
    return {
        list: () => list,
        add: (text) => {
            list = [...list, text].slice(-50);
            try {
                localStorage.setItem(key, JSON.stringify(list));
            } catch {
                // As above.
            }
        },
    };
}

const feeds = new Map<string, Feed>();
/** How many lines are kept; the owner's setting. */
export const limits = { lines: 5000 };

export function feedOf(uuid: string): Feed {
    let feed = feeds.get(uuid);
    if (!feed) {
        const made = new Feed(
            async () => (await http.get<{ attributes?: { lines?: string[] } }>(`/api/client/servers/${uuid}/logs`)).data.attributes?.lines ?? [],
            () => feeds.get(uuid) === made && feeds.delete(uuid)
        );
        made.max = limits.lines;
        made.ours = quiet(uuid);
        feeds.set(uuid, (feed = made));
    }
    return feed;
}

/** Listens to the panel's own connection. No second one is opened, however many consoles are on the page. */
export function useFeed(uuid: string): Feed {
    const feed = feedOf(uuid);
    const me = useRef({}).current;
    const { t } = useWords();
    useEffect(() => feed.join(me), [feed, me]);
    const hear = (own = false, level?: Level) => (text: string) => feed.hear(me, text, own, level);
    useServerWebsocketEvent('console output', hear());
    useServerWebsocketEvent('install output', hear());
    useServerWebsocketEvent('transfer logs', hear());
    useServerWebsocketEvent('daemon message', hear(true));
    useServerWebsocketEvent('daemon error', hear(true, 2));
    useServerWebsocketEvent('transfer status', (status) => {
        if (status === 'failed' || status === 'failure') hear(true, 2)(t('state.moved_not'));
    });
    const known = ['running', 'starting', 'stopping', 'offline'];
    useServerWebsocketEvent('status', (state) => {
        const before = feed.state;
        feed.state = state;
        // The first one after connecting is no news.
        if (before !== null && before !== state && known.includes(state)) hear(true)(t(`state.now_${state}`));
    });
    return feed;
}

export const useVersion = (feed: Feed) => useSyncExternalStore(feed.subscribe, () => feed.version);
