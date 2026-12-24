import { Input, loadIconNames, NamedIcon, Spinner } from '@pterodactyl/sdk';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useWords } from './words';

const SHOWN = 120;
/** Shown first, before anybody searches: what fits commands. */
const GOOD = ['terminal', 'megaphone', 'message-square', 'users-round', 'user-round-plus', 'user-round-x', 'gavel', 'shield', 'crown', 'gift', 'swords', 'heart', 'sun', 'moon', 'cloud-sun', 'cloud-rain', 'zap', 'map', 'navigation', 'globe', 'save', 'archive', 'rotate-ccw', 'power', 'timer', 'clock', 'gauge', 'activity', 'bug', 'wrench', 'settings-2', 'key-round', 'lock', 'bell', 'flag', 'star', 'flame', 'trash-2', 'eraser', 'broom', 'sparkles', 'skull', 'pickaxe', 'hammer', 'box', 'trophy', 'music', 'eye'];

/** Any of the panel's icons. */
export default function IconPicker({ value, onChange }: { value: string | null; onChange: (icon: string | null) => void }) {
    const { t } = useWords();
    const [word, setWord] = useState('');
    const { data: names } = useQuery({ queryKey: ['ext', 'commands', 'icons'], queryFn: loadIconNames, staleTime: Infinity });
    const asked = word.trim().toLowerCase().replace(/\s+/g, '-');
    const all = asked ? (names ?? []).filter((name) => name.includes(asked)) : GOOD.filter((name) => !names || names.includes(name));
    const found = value && !asked && !all.includes(value) ? [value, ...all] : all;
    return (
        <div className='cmdt-icons'>
            <Input aria-label={t('edit.icon_search')} placeholder={t('edit.icon_search')} value={word} onChange={(event) => setWord(event.target.value)} />
            {!names ? (
                <Spinner />
            ) : (
                <div role='group' aria-label={t('edit.icon')} className='cmdt-icon-list'>
                    {!asked && (
                        <button type='button' className='cmdt-icon-none' aria-pressed={value === null} onClick={() => onChange(null)}>
                            {t('edit.icon_none')}
                        </button>
                    )}
                    {found.slice(0, SHOWN).map((name) => (
                        <button key={name} type='button' title={name.replaceAll('-', ' ')} aria-label={name.replaceAll('-', ' ')} aria-pressed={name === value} onClick={() => onChange(name)}>
                            <NamedIcon name={name} size={20} aria-hidden />
                        </button>
                    ))}
                </div>
            )}
            {names && found.length > SHOWN && <p className='cmdt-help'>{t('edit.icon_more', { shown: SHOWN, all: found.length })}</p>}
            {names && asked && !found.length && <p className='cmdt-help'>{t('edit.icon_nothing')}</p>}
        </div>
    );
}
