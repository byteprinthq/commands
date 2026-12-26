import { http, useCurrentServerRequired, useServerPermission } from '@pterodactyl/sdk';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import type { Run } from './api';
import { useOpen } from './plans';

// Seldom needed, and it would bring the buttons of the console along to every page.
const Waiting = lazy(() => import('./Quick').then((quick) => ({ default: quick.Waiting })));

/** Where the extension Plans closed Commands, what is still on its way can be held back above the console. */
export default function Held() {
    const { uuid } = useCurrentServerRequired().attributes;
    const open = useOpen('commands', uuid);
    const allowed = useServerPermission('control.console');
    const path = `/api/client/extensions/commands/servers/${uuid}`;
    const { data } = useQuery({
        queryKey: ['ext', 'commands', path, 'runs'],
        queryFn: async () => (await http.get<{ runs: Run[] }>(`${path}/runs`)).data.runs,
        enabled: !open && allowed,
    });
    return !open && data?.length ? (
        <Suspense fallback={null}>
            <Waiting path={path} started={data} />
        </Suspense>
    ) : null;
}
