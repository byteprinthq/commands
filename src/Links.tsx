import { Button, Dialog, http, httpErrorToHuman, Input, NamedIcon, PageContentBlock, PageHeading, Spinner, toast } from '@pterodactyl/sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import IconPicker from './IconPicker';
import Plain from './output/Plain';
import { apart, useWords } from './words';
import { mark } from './mark';

interface Link {
    id: number;
    name: string;
    icon: string | null;
    url: string;
    eggs: number[] | null;
}
interface Data {
    links: Link[];
    eggs: { id: number; name: string }[];
}
type Draft = Omit<Link, 'id'>;

const PATH = '/api/admin/extensions/commands/links';
const KEY = ['ext', 'commands', 'links'];
const WORDS = ['name', 'id', 'address', 'port', 'node'] as const;
const EMPTY: Draft = { name: '', icon: 'external-link', url: 'https://', eggs: null };

/** For the owner: buttons above the console of a server that open an address, with values of that server filled in. */
export default function Links() {
    const { t, problem, dir } = useWords();
    const client = useQueryClient();
    const { data, error, refetch } = useQuery({ queryKey: KEY, queryFn: async () => (await http.get<Data>(PATH)).data });
    const [editing, setEditing] = useState<{ id: number | null; start: Draft } | null>(null);
    const [dropping, setDropping] = useState<Link | null>(null);
    const fail = (error: unknown) => toast.error(problem(error));
    const again = () => client.invalidateQueries({ queryKey: KEY });
    const save = useMutation({ mutationFn: ({ id, what }: { id: number | null; what: Draft }) => (id === null ? http.post(PATH, what) : http.put(`${PATH}/${id}`, what)), onSuccess: () => (void again(), setEditing(null)) });
    const drop = useMutation({ mutationFn: (id: number) => http.delete(`${PATH}/${id}`), onSuccess: () => (void again(), setDropping(null)), onError: fail });
    const order = useMutation({ mutationFn: (ids: number[]) => http.put(`${PATH}/order`, { ids }), onSettled: again, onError: fail });
    const move = (at: number, by: number) => {
        const ids = data!.links.map((one) => one.id);
        ids.splice(at + by, 0, ...ids.splice(at, 1));
        order.mutate(ids);
    };
    const open = (start: Draft, id: number | null) => {
        save.reset();
        setEditing({ start, id });
    };
    const games = (link: Link) => (link.eggs === null ? t('links.every') : t('links.games', { count: link.eggs.length }));

    return (
        <PageContentBlock title={t('links.title')}>
            <div dir={dir} className='cmdt-page'>
                <PageHeading title={t('links.title')} description={t('links.about')} />
                {!data ? (
                    error ? (
                        <div role='alert' className='cmdt-problem'>
                            <p>{httpErrorToHuman(error)}</p>
                            <Button className='cmdt-word' isSecondary color='grey' onClick={() => void refetch()}>
                                {t('again')}
                            </Button>
                        </div>
                    ) : (
                        <div className='cmdt-loading'>
                            <Spinner />
                        </div>
                    )
                ) : (
                    <>
                        <div>
                            <Button className='cmdt-word' onClick={() => open(EMPTY, null)}>
                                {t('links.add')}
                            </Button>
                        </div>
                        {data.links.length === 0 && <p className='cmdt-help'>{t('links.empty')}</p>}
                        <ul className='cmdt-kept cmdt-links'>
                            {data.links.map((link, at) => (
                                <li key={link.id}>
                                    <span className='cmdt-list-name'>
                                        {link.icon && <NamedIcon name={link.icon} aria-hidden />}
                                        <bdi translate='no'>{link.name}</bdi>
                                        <code><bdi dir='ltr'>{link.url}</bdi></code>
                                        <span className='cmdt-help'>{games(link)}</span>
                                    </span>
                                    <span className='cmdt-links-acts'>
                                        <Plain label={t('links.earlier', { name: apart(link.name) })} disabled={at === 0 || order.isPending} onClick={() => move(at, -1)}>
                                            <ArrowUp aria-hidden />
                                        </Plain>
                                        <Plain label={t('links.later', { name: apart(link.name) })} disabled={at === data.links.length - 1 || order.isPending} onClick={() => move(at, 1)}>
                                            <ArrowDown aria-hidden />
                                        </Plain>
                                        <Plain label={t('manage.edit', { name: apart(link.name) })} onClick={() => open(link, link.id)}>
                                            <Pencil aria-hidden />
                                        </Plain>
                                        <Plain label={t('manage.delete_name', { name: apart(link.name) })} onClick={() => setDropping(link)}>
                                            <Trash2 aria-hidden />
                                        </Plain>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
                {editing && data && <Edit key={editing.id ?? 'new'} fresh={editing.id === null} start={editing.start} eggs={data.eggs} busy={save.isPending} wrong={save.error ? problem(save.error) : null} onClose={() => setEditing(null)} onSave={(what) => save.mutate({ id: editing.id, what })} />}
                <Dialog open={dropping !== null} onClose={() => setDropping(null)} title={t('manage.delete')}>
                    <p dir={dir} ref={mark} className='cmdt-form'>{dropping && t('links.delete_ask', { name: apart(dropping.name) })}</p>
                    <Dialog.Footer>
                        <Button className='cmdt-word' isSecondary color='grey' onClick={() => setDropping(null)}>
                            {t('cancel')}
                        </Button>
                        <Button className='cmdt-word' color='red' isLoading={drop.isPending} onClick={() => dropping && drop.mutate(dropping.id)}>
                            {t('manage.delete')}
                        </Button>
                    </Dialog.Footer>
                </Dialog>
            </div>
        </PageContentBlock>
    );
}

interface EditProps {
    fresh: boolean;
    start: Draft;
    eggs: Data['eggs'];
    busy: boolean;
    wrong: string | null;
    onSave: (what: Draft) => void;
    onClose: () => void;
}

function Edit({ fresh, start, eggs, busy, wrong, onSave, onClose }: EditProps) {
    const { t, dir } = useWords();
    const id = useId();
    const [draft, setDraft] = useState<Draft>({ name: start.name, icon: start.icon, url: start.url, eggs: start.eggs });
    const [word, setWord] = useState('');
    const address = useRef<HTMLInputElement>(null);
    const change = (part: Partial<Draft>) => setDraft((now) => ({ ...now, ...part }));
    /** Where the cursor stands, else at the end. */
    const put = (name: string) => {
        const from = address.current?.selectionStart ?? draft.url.length;
        const to = address.current?.selectionEnd ?? from;
        change({ url: `${draft.url.slice(0, from)}{${name}}${draft.url.slice(to)}` });
        address.current?.focus();
    };
    const chosen = new Set(draft.eggs ?? []);
    const found = eggs.filter((egg) => egg.name.toLowerCase().includes(word.trim().toLowerCase()));
    const ready = draft.name.trim() !== '' && draft.url.startsWith('https://') && draft.url.length > 8 && (draft.eggs === null || draft.eggs.length > 0);

    return (
        <Dialog open preventExternalClose onClose={onClose} title={t(fresh ? 'links.add' : 'edit.title')}>
            <form
                id={`${id}-link`}
                dir={dir}
                ref={mark}
                className='cmdt-form'
                onSubmit={(event) => {
                    event.preventDefault();
                    if (ready) onSave(draft);
                }}
            >
                <div className='cmdt-field'>
                    <label htmlFor={`${id}-name`}>{t('edit.name')}</label>
                    <Input id={`${id}-name`} autoFocus value={draft.name} maxLength={60} onChange={(event) => change({ name: event.target.value })} />
                </div>
                <div className='cmdt-field'>
                    <label htmlFor={`${id}-url`}>{t('links.address')}</label>
                    <Input ref={address} id={`${id}-url`} dir='ltr' inputMode='url' spellCheck={false} value={draft.url} maxLength={500} onChange={(event) => change({ url: event.target.value })} />
                    <p className='cmdt-help'>{t('links.address_help')}</p>
                    <div className='cmdt-people cmdt-values' role='group' aria-label={t('links.values')}>
                        {WORDS.map((name) => (
                            <button key={name} type='button' onClick={() => put(name)}>
                                {t(`links.value.${name}`)}
                                <code dir='ltr'>{`{${name}}`}</code>
                            </button>
                        ))}
                    </div>
                </div>
                <fieldset className='cmdt-field'>
                    <legend>{t('links.where')}</legend>
                    <div className='cmdt-choices'>
                        <label>
                            <input type='radio' name={`${id}-where`} checked={draft.eggs === null} onChange={() => change({ eggs: null })} />
                            {t('links.every')}
                        </label>
                        <label>
                            <input type='radio' name={`${id}-where`} checked={draft.eggs !== null} onChange={() => change({ eggs: draft.eggs ?? [] })} />
                            {t('links.some')}
                        </label>
                    </div>
                    {draft.eggs !== null && (
                        <>
                            {eggs.length > 8 && <Input type='search' aria-label={t('links.search_game')} placeholder={t('links.search_game')} value={word} onChange={(event) => setWord(event.target.value)} />}
                            <div className='cmdt-people' role='group' aria-label={t('links.where')}>
                                {found.map((egg) => (
                                    <button key={egg.id} type='button' translate='no' aria-pressed={chosen.has(egg.id)} onClick={() => change({ eggs: chosen.has(egg.id) ? draft.eggs!.filter((one) => one !== egg.id) : [...draft.eggs!, egg.id] })}>
                                        <bdi>{egg.name}</bdi>
                                    </button>
                                ))}
                            </div>
                        </>
                    )}
                </fieldset>
                <fieldset className='cmdt-field'>
                    <legend>{t('edit.icon')}</legend>
                    <IconPicker value={draft.icon} onChange={(icon) => change({ icon })} />
                </fieldset>
                {wrong && (
                    <p role='alert' className='cmdt-wrong'>
                        {wrong}
                    </p>
                )}
            </form>
            <Dialog.Footer>
                <Button className='cmdt-word' isSecondary color='grey' onClick={onClose}>
                    {t('cancel')}
                </Button>
                <Button className='cmdt-word' type='submit' form={`${id}-link`} disabled={!ready} isLoading={busy}>
                    {t('save')}
                </Button>
            </Dialog.Footer>
        </Dialog>
    );
}
