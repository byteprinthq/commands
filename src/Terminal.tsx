import { cn, Portal, useCurrentServerRequired, usePanelLocation, useServerPermission } from '@pterodactyl/sdk';
import type { ViewProps } from '@pterodactyl/sdk/theme';
import { useEffect, useRef, useState } from 'react';
import { serverPath, useCommands, usePowerState } from './api';
import Console from './output/Console';
import { feedOf } from './output/useFeed';
import { useOpen } from './plans';
import { useWords } from './words';

/** Takes the place of the panel's console, in every theme. */
export default function Terminal({ model, className }: ViewProps<'server.terminal'>) {
    const { uuid } = useCurrentServerRequired().attributes;
    const { t } = useWords();
    const allowed = useServerPermission('control.console');
    const path = serverPath(uuid);
    // Closed by the extension Plans: the console stays, without the quick commands.
    const open = useOpen('commands', uuid);
    // The panel keeps the console in every page of a server, out of sight. The buttons are asked for when somebody sees them.
    const seen = /^\/server\/[^/]+\/?$/.test(usePanelLocation().pathname);
    const { data } = useCommands(path, allowed && open && seen);
    const state = usePowerState(uuid);
    const [full, setFull] = useState(false);
    const away = allowed && model.command.disabled;

    // The connection was away: ask for what was said meanwhile.
    const was = useRef(away);
    useEffect(() => {
        if (was.current && !away) void feedOf(uuid).catchUp();
        was.current = away;
    }, [away, uuid]);

    const shared = { uuid, path, all: data, state, away, allowed, seed: model.command.history };
    return full ? (
        <>
            <div className={cn('cmdt-elsewhere', className)}>{t('output.is_full')}</div>
            <Full close={() => setFull(false)}>
                <Console {...shared} full onFull={() => setFull(false)} />
            </Full>
        </>
    ) : (
        <Console {...shared} className={className} onFull={() => setFull(true)} />
    );
}

/** Over the whole page. The page behind it neither scrolls nor takes the keyboard. */
function Full({ close, children }: { close: () => void; children: React.ReactNode }) {
    const { t } = useWords();
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        box.current?.querySelector<HTMLElement>('textarea:not(:disabled), .cmdt-scroll')?.focus();
        const { overflow } = document.body.style;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = overflow;
            before?.focus?.();
        };
    }, []);
    return (
        <Portal>
            <div
                ref={box}
                role='dialog'
                aria-modal='true'
                aria-label={t('title_console')}
                className='cmdt-full'
                onKeyDown={(event) => {
                    // Boxes that open from here are inside for React, but not in the page.
                    if (!box.current?.contains(event.target as Node)) return;
                    if (event.key === 'Escape') close();
                    if (event.key !== 'Tab' || event.defaultPrevented) return;
                    const all = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, textarea:not(:disabled), [tabindex="0"]')].filter((one) => one.tabIndex >= 0 && one.offsetParent);
                    const edge = event.shiftKey ? all[0] : all.at(-1);
                    if (document.activeElement === edge) (event.preventDefault(), (event.shiftKey ? all.at(-1) : all[0])?.focus());
                }}
            >
                {children}
            </div>
        </Portal>
    );
}
