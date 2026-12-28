import { PageHeading, ServerContentBlock, useCurrentServerRequired } from '@pterodactyl/sdk';
import { serverPath } from './api';
import Credit from './Credit';
import Manage from './Manage';
import { useWords } from './words';

export default function Page() {
    const { uuid } = useCurrentServerRequired().attributes;
    const { t } = useWords();
    return (
        <ServerContentBlock title={t('title')}>
            <div className='cmdt-page'>
                <PageHeading title={t('title')} description={t('about')} />
                <Manage path={serverPath(uuid)} scopes={['server', 'mine', 'egg']} />
            </div>
            <Credit />
        </ServerContentBlock>
    );
}
