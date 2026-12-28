import './styles.css';
import { definePterodactylExtension, http } from '@pterodactyl/sdk';
import Held from './Held';
import { limits } from './output/limits';
import { useOpen } from './plans';
import { forgetHistories, sideOn } from './prefs';
import Side from './Side';
import { named } from './named';

export default definePterodactylExtension({
    setup({ config, views, slots, screens }) {
        limits.lines = Math.min(20_000, Math.max(500, Number(config.lines) || 5000));
        sideOn.now = config.side !== false;
        // What somebody typed goes when they sign out. The panel's own client goes through here too.
        http.interceptors.request.use((request) => {
            if (request.url && /\/auth\/logout$/.test(request.url)) forgetHistories();
            return request;
        });
        const console = () => import('./Terminal');
        views.override('server.terminal', { load: console });
        // The panel waits five seconds for a view. On a page of a server the console is needed at once, so it begins now.
        if (location.pathname.startsWith('/server/')) console().catch(() => undefined);
        slots.register('server.navigation.after', Side);
        slots.register('server.console.before', Held);
        screens.register('main', named(() => import('./Page')), { visible: ({ server }) => useOpen('commands', server) });
        screens.register('egg', named(() => import('./EggPage')));
        screens.register('links', named(() => import('./Links')));
    },
});
