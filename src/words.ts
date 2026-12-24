import { http, httpErrorToHuman, useExtensionTranslation } from '@pterodactyl/sdk';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';

type Texts = Record<string, string>;
interface Nested {
    [key: string]: string | Nested;
}
/** { ask: { send: 'Send' } } becomes { 'ask.send': 'Send' }. */
export const flat = (texts: Nested, before = ''): Texts => Object.assign({}, ...Object.entries(texts).map(([key, text]) => (typeof text === 'string' ? { [before + key]: text } : flat(text, `${before}${key}.`))));
const load = async (language: string, name: string): Promise<Texts> => {
    try {
        const { data } = await http.get<Record<string, Record<string, Nested>>>('/locales/locale.json', { params: { locale: language, namespace: name } });
        return flat(data[language]?.[name] ?? {});
    } catch (error) {
        // A language this extension does not have. English is always there, so without it everything is tried again.
        if (language !== 'en') return {};
        throw error;
    }
};
const fill = (texts: Texts | undefined, key: string, values: Record<string, string | number>, locale: string): string => {
    if (!texts) return '';
    const form = typeof values.count === 'number' ? `${key}_${new Intl.PluralRules(locale).select(values.count)}` : key;
    return (texts[form in texts ? form : key] ?? '').replace(/\{\{([\w.-]+)\}\}/g, (all, name: string) => (name in values ? String(values[name]) : all));
};

/** With any language but English the panel asks for two at once, which its own route may refuse. Then they are asked for one by one. */
function useGroup(group: string, known: string) {
    const { t, locale, ready } = useExtensionTranslation(group);
    const missing = t(known) === known;
    const language = locale.toLowerCase().slice(0, 2);
    const { data } = useQuery({
        queryKey: ['ext', 'commands', 'words', group, language],
        queryFn: async () => ({ ...(await load('en', `ext-commands::${group}`)), ...(language === 'en' ? {} : await load(language, `ext-commands::${group}`)) }),
        // Not before the panel has tried. Until then nothing is said rather than the names of the texts.
        enabled: missing && ready,
        staleTime: Infinity,
        gcTime: Infinity,
    });
    // Nothing for a moment is better than the names of the texts.
    const own = useCallback((key: string, values: Record<string, string | number> = {}): string => {
        if (!ready) return '';
        if (missing) return fill(data, key, values, locale);
        const text = t(key, values);
        // The panel hands back the name of a text it does not have.
        return text === key ? '' : text;
    }, [ready, missing, data, locale, t]);
    return { t: own, locale };
}

/** The words of resources/lang/<language>/ui.php. Text for people never stands in the code. */
export function useWords() {
    const { t, locale } = useGroup('ui', 'title');
    const problem = useCallback(
        (error: unknown): string => {
            const answer = (error as { response?: { status?: number; data?: { stop?: string; about?: Record<string, string | number> } } } | null)?.response;
            // The panel's own words for a missing right are English, or none at all.
            return (answer?.data?.stop && t(`stops.${answer.data.stop}`, answer.data.about)) || (answer?.status === 403 && t('stops.denied')) || httpErrorToHuman(error);
        },
        [t]
    );
    return { t, locale, problem };
}

/** What the commands of the games do: resources/lang/<language>/games.php. */
export const useGameWords = () => useGroup('games', 'save');

/** A name from outside stands in a sentence without turning its direction. */
export const apart = (name: string) => `\u2068${name}\u2069`;

/** The name of a value stands alone as a question. */
export const asQuestion = (word: string, locale: string) => word.charAt(0).toLocaleUpperCase(locale) + word.slice(1);

/** The language of the panel, not of the browser, with the digits the console itself has. */
export const plainDigits = (locale: string) => `${locale}-u-nu-latn`;
