import { useCurrentResource } from '@pterodactyl/sdk';
import { eggPath } from './api';
import Credit from './Credit';
import Manage from './Manage';
import { useWords } from './words';

/** For the owner: commands that every server of an egg gets. */
export default function EggPage() {
    const resource = useCurrentResource();
    const { t } = useWords();
    if (resource?.kind !== 'admin.egg') return null;
    return (
        <div className='cmdt-page'>
            <p className='cmdt-help cmdt-lead'>{t('egg.about')}</p>
            {(window as unknown as { SiteConfiguration?: { extensions?: { id: string }[] } }).SiteConfiguration?.extensions?.some((one) => one.id === 'plans') && <p className='cmdt-help'>{t('egg.plans')}</p>}
            <Manage path={eggPath(resource.resource.attributes.id)} scopes={['egg']} />
            <Credit />
        </div>
    );
}
