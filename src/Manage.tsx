import { Button, Dialog, DropdownMenu, DropdownMenuItem, http, httpErrorToHuman, NamedIcon, Spinner, toast } from '@pterodactyl/sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, Ellipsis, GripVertical, Pencil, Trash2, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useCommands, useGame, type All, type Command, type Definition, type Scope } from './api';
import Editor, { EMPTY } from './Editor';
import Sets from './Sets';
import { useSort } from './sort';
import { apart, useWords } from './words';
import { mark } from './mark';

const definition = ({ name, icon, tone, section, ask, steps, fields }: Command): Definition => ({ name, icon, tone, section, ask, steps, fields });
const FORMAT = 'console-tools';

/** All quick commands of a place, to make, change, order, take along and bring back. On a server, or for an egg. */
export default function Manage({ path, scopes }: { path: string; scopes: readonly Scope[] }) {
    const { t, problem } = useWords();
    const client = useQueryClient();
    const { data, error, refetch } = useCommands(path);
    const [editing, setEditing] = useState<{ command: Command | null; start: Definition; scope: Scope } | null>(null);
    const [sets, setSets] = useState(false);
    const [bring, setBring] = useState<unknown[] | null>(null);
    const file = useRef<HTMLInputElement>(null);
    const game = useGame(data?.game);
    const refresh = () => client.invalidateQueries({ queryKey: ['ext', 'commands', path], exact: true });
    const mine = useMemo(() => scopes.filter((scope) => (scope === 'egg' ? data?.can.egg : scope === 'mine' ? data?.can.mine : data?.can.server)), [scopes, data]);

    const add = useMutation({
        mutationFn: ({ commands, scope, at }: { commands: unknown[]; scope: Scope; at?: number }) => http.post(path, { commands, scope, at }),
        onSuccess: (_, { commands }) => {
            void refresh();
            setEditing(null);
            setSets(false);
            setBring(null);
            if (commands.length > 1) toast.success(t('manage.added', { count: commands.length }));
        },
    });
    const save = useMutation({ mutationFn: ({ id, what }: { id: number; what: Definition }) => http.put(`${path}/${id}`, what), onSuccess: () => (void refresh(), setEditing(null)) });
    const drop = useMutation({
        mutationFn: async (command: Command) => (await http.delete<{ at: number }>(`${path}/${command.id}`)).data.at,
        onSuccess: (at, command) => {
            client.setQueryData<All>(['ext', 'commands', path], (now) => now && { ...now, commands: now.commands.filter((one) => one.id !== command.id) });
            toast(t('manage.deleted', { name: apart(command.name) }), !mine.includes(command.scope) ? undefined : { duration: 10_000, action: { label: t('manage.undo'), onClick: () => add.mutate({ commands: [definition(command)], scope: command.scope, at }, { onError: (error) => toast.error(problem(error)) }) } });
        },
        onError: (error) => toast.error(problem(error)),
    });
    const order = useMutation({
        mutationFn: ({ scope, ids }: { scope: Scope; ids: number[] }) => http.put(`${path}/order`, { scope, ids }),
        onMutate: ({ scope, ids }) => client.setQueryData<All>(['ext', 'commands', path], (now) => now && { ...now, commands: [...now.commands.filter((one) => one.scope !== scope), ...ids.flatMap((id) => now.commands.find((one) => one.id === id) ?? [])] }),
        onError: (error) => (toast.error(problem(error)), void refresh()),
    });

    if (!data)
        return error ? (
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
        );

    const open = (start: Definition, scope: Scope, command: Command | null = null) => {
        add.reset();
        save.reset();
        setEditing({ start, scope, command });
    };
    const toFile = () => {
        const commands = data.commands.filter((one) => mine.includes(one.scope)).map(definition);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify({ format: FORMAT, version: 1, commands }, null, 2)], { type: 'application/json' }));
        link.download = 'quick-commands.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    const read = async (chosen: File | undefined) => {
        try {
            if (!chosen || chosen.size > 1_000_000) throw new Error();
            const found = JSON.parse(await chosen.text()) as { format?: unknown; commands?: unknown };
            if (found.format !== FORMAT || !Array.isArray(found.commands) || !found.commands.length || !found.commands.every((one) => typeof one === 'object' && one !== null && !Array.isArray(one))) throw new Error();
            add.reset();
            setBring(found.commands);
        } catch {
            toast.error(t('manage.not_ours'));
        }
    };
    const own = data.commands.filter((one) => mine.includes(one.scope));
    const first = mine.includes('server') ? 'server' : mine[0];

    return (
        <div className='cmdt-manage'>
            {first && (
                <div className='cmdt-actions'>
                    <Button className='cmdt-word' onClick={() => open(EMPTY, first)}>{t('manage.new')}</Button>
                    {game && (
                        <Button className='cmdt-word' isSecondary color='grey' onClick={() => (add.reset(), setSets(true))}>
                            {t('manage.sets')}
                        </Button>
                    )}
                    <span className='cmdt-gap' />
                    <DropdownMenu triggerClassName='cmdt-plain' triggerContent={<Ellipsis aria-label={t('manage.more')} />}>
                        <DropdownMenuItem icon={Upload} onClick={() => file.current?.click()}>
                            {t('manage.import')}
                        </DropdownMenuItem>
                        <DropdownMenuItem icon={Download} disabled={!own.length} onClick={toFile}>
                            {t('manage.export')}
                        </DropdownMenuItem>
                    </DropdownMenu>
                    <input ref={file} type='file' accept='.json,application/json' hidden onChange={(event) => (void read(event.target.files?.[0]), (event.target.value = ''))} />
                </div>
            )}
            {!!data.most && first && <p className='cmdt-help'>{t('manage.room', { used: data.used ?? 0, most: data.most })}</p>}
            {scopes.map((scope) => {
                const commands = data.commands.filter((one) => one.scope === scope);
                const may = mine.includes(scope);
                // Nothing there and nothing to add: no empty heading.
                if (!commands.length && (!may || own.length > 0)) return null;
                if (!commands.length && (scope !== first || data.commands.length > 0)) return null;
                return (
                    <section key={scope} className='cmdt-part'>
                        {(scopes.length > 1 || commands.length > 0) && own.length + commands.length > 0 && <h2>{t(`scope.${scope}`)}</h2>}
                        {scope === 'mine' && !may && <p className='cmdt-help'>{t('manage.own_off')}</p>}
                        {commands.length ? (
                            <List
                                commands={commands}
                                may={may}
                                onSort={(ids) => order.mutate({ scope, ids })}
                                onEdit={(command) => open(definition(command), scope, command)}
                                onCopy={(command) => open({ ...definition(command), name: t('manage.copy_of', { name: command.name }).slice(0, 60) }, may ? scope : first!)}
                                mayDrop={may || scope === 'mine'}
                                mayCopy={first !== undefined}
                                onDrop={(command) => drop.mutate(command)}
                            />
                        ) : (
                            <div className='cmdt-none'>
                                <h2>{t('manage.none')}</h2>
                                <p>{t(game ? 'manage.none_sets' : 'manage.none_help')}</p>
                            </div>
                        )}
                    </section>
                );
            })}
            {!first && !data.commands.length && <p className='cmdt-help'>{t('manage.nobody')}</p>}
            {editing && (
                <Editor
                    start={editing.start}
                    scope={editing.scope}
                    scopes={editing.command ? [editing.scope] : mine}
                    fresh={!editing.command}
                    sections={[...new Set(data.commands.flatMap((one) => one.section ?? []))]}
                    busy={add.isPending || save.isPending}
                    wrong={add.error || save.error ? problem(add.error ?? save.error) : null}
                    onSave={(what, scope) => (editing.command ? save.mutate({ id: editing.command.id, what }) : add.mutate({ commands: [what], scope }))}
                    onClose={() => setEditing(null)}
                />
            )}
            {sets && game && <Sets game={game} scopes={mine} there={data.commands} busy={add.isPending} wrong={add.error ? problem(add.error) : null} onAdd={(commands, scope) => add.mutate({ commands, scope })} onClose={() => setSets(false)} />}
            {bring && <Bring commands={bring} scopes={mine} busy={add.isPending} wrong={add.error ? problem(add.error) : null} onAdd={(scope) => add.mutate({ commands: bring, scope })} onClose={() => setBring(null)} />}
        </div>
    );
}

interface ListProps {
    commands: readonly Command[];
    may: boolean;
    mayDrop: boolean;
    mayCopy: boolean;
    onSort: (ids: number[]) => void;
    onEdit: (command: Command) => void;
    onCopy: (command: Command) => void;
    onDrop: (command: Command) => void;
}
function List({ commands, may, mayDrop, mayCopy, onSort, onEdit, onCopy, onDrop }: ListProps) {
    const { t } = useWords();
    const box = useRef<HTMLUListElement>(null);
    const ids = useMemo(() => commands.map((one) => one.id), [commands]);
    const { order, held, handle } = useSort(box, ids, onSort);
    return (
        <ul ref={box} className='cmdt-list'>
            {order.flatMap((id, n) => {
                const command = commands.find((one) => one.id === id);
                if (!command) return [];
                return (
                    <li key={id} data-held={held === id || undefined}>
                        {may && commands.length > 1 && (
                            <button type='button' className='cmdt-plain cmdt-handle' aria-label={t('manage.move', { name: apart(command.name), at: n + 1, all: order.length })} {...handle(id)}>
                                <GripVertical aria-hidden />
                            </button>
                        )}
                        {command.icon && (
                            <span className='cmdt-list-icon' data-tone={command.tone}>
                                <NamedIcon name={command.icon} aria-hidden />
                            </span>
                        )}
                        <span className='cmdt-list-name'>
                            <bdi translate='no'>{command.name}</bdi>
                            <code dir='ltr'>{command.steps[0].run}</code>
                        </span>
                        <span className='cmdt-list-about'>
                            {command.steps.length > 1 && <span>{t('manage.steps', { count: command.steps.length })}</span>}
                            {command.section && <bdi translate='no'>{command.section}</bdi>}
                        </span>
                        {may && (
                            <button type='button' className='cmdt-plain' aria-label={t('manage.edit', { name: apart(command.name) })} title={t('edit.title')} onClick={() => onEdit(command)}>
                                <Pencil aria-hidden />
                            </button>
                        )}
                        {mayDrop && !mayCopy && (
                            <button type='button' className='cmdt-plain' aria-label={t('manage.delete_name', { name: apart(command.name) })} title={t('manage.delete')} onClick={() => onDrop(command)}>
                                <Trash2 aria-hidden />
                            </button>
                        )}
                        {mayCopy && (
                            <DropdownMenu triggerClassName='cmdt-plain' triggerContent={<Ellipsis aria-label={t('manage.more_of', { name: apart(command.name) })} />}>
                                <DropdownMenuItem icon={Copy} onClick={() => onCopy(command)}>
                                    {t('manage.copy')}
                                </DropdownMenuItem>
                                {mayDrop && (
                                    <DropdownMenuItem icon={Trash2} danger onClick={() => onDrop(command)}>
                                        {t('manage.delete')}
                                    </DropdownMenuItem>
                                )}
                            </DropdownMenu>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

/** Before a file is taken over: how many, and for whom. */
function Bring({ commands, scopes, busy, wrong, onAdd, onClose }: { commands: readonly unknown[]; scopes: readonly Scope[]; busy: boolean; wrong: string | null; onAdd: (scope: Scope) => void; onClose: () => void }) {
    const { t } = useWords();
    const [scope, setScope] = useState<Scope>(scopes.includes('server') ? 'server' : scopes[0]);
    const names = commands.map((one) => (typeof one === 'object' && one && 'name' in one ? String(one.name).slice(0, 60) : '?'));
    return (
        <Dialog open onClose={onClose} title={t('manage.import_title', { count: commands.length })}>
            <div ref={mark} className='cmdt-form'>
                <ul className='cmdt-names'>
                    {names.slice(0, 100).map((name, n) => (
                        <li key={n}>
                            <bdi translate='no'>{name}</bdi>
                        </li>
                    ))}
                </ul>
                <For scopes={scopes} scope={scope} onChange={setScope} />
                {wrong && (
                    <p role='alert' className='cmdt-wrong'>
                        {wrong}
                    </p>
                )}
            </div>
            <Dialog.Footer>
                <Button className='cmdt-word' isSecondary color='grey' onClick={onClose}>
                    {t('cancel')}
                </Button>
                <Button className='cmdt-word' isLoading={busy} onClick={() => onAdd(scope)}>
                    {t('manage.import_do')}
                </Button>
            </Dialog.Footer>
        </Dialog>
    );
}

export function For({ scopes, scope, onChange }: { scopes: readonly Scope[]; scope: Scope; onChange: (scope: Scope) => void }) {
    const { t } = useWords();
    if (scopes.length < 2) return null;
    return (
        <fieldset className='cmdt-field'>
            <legend>{t('edit.for')}</legend>
            <div className='cmdt-choices'>
                {scopes.map((one) => (
                    <label key={one}>
                        <input type='radio' name='cmdt-for' checked={scope === one} onChange={() => onChange(one)} />
                        {t(`scope.${one}`)}
                    </label>
                ))}
            </div>
        </fieldset>
    );
}
