import { httpErrorToHuman } from '@pterodactyl/sdk';
import { useCallback } from 'react';
import { useExtensionTranslation } from './spoken';

function useGroup(group: string) {
    const { t, locale } = useExtensionTranslation(group);
    // Nothing is better than the name of a text.
    const own = useCallback(
        (key: string, values?: Record<string, string | number>): string => {
            const text = t(key, values);
            return text === key ? '' : text;
        },
        [t]
    );
    return { t: own, locale };
}

/** The words of resources/lang/<language>/ui.php. Text for people never stands in the code. */
export function useWords() {
    const { t, locale } = useGroup('ui');
    const problem = useCallback(
        (error: unknown): string => {
            const answer = (error as { response?: { status?: number; data?: { stop?: string; about?: Record<string, string | number> } } } | null)?.response;
            // The panel's own words for a missing right are English, or none at all.
            return (answer?.data?.stop && t(`stops.${answer.data.stop}`, answer.data.about)) || (answer?.status === 403 && t('stops.denied')) || httpErrorToHuman(error);
        },
        [t]
    );
    return { t, locale, problem, dir: directionOf(locale) };
}

/** Arabic is read from the right, also where the panel itself keeps to the left. */
const directionOf = (locale: string) => (/^(ar|fa|he|ur)/.test(locale) ? 'rtl' : 'ltr');

/** What the commands of the games do: resources/lang/<language>/games.php. */
export const useGameWords = () => useGroup('games');

/** A name from outside stands in a sentence without turning its direction. */
export const apart = (name: string) => `\u2068${name}\u2069`;

/** The name of a value stands alone as a question. */
export const asQuestion = (word: string, locale: string) => word.charAt(0).toLocaleUpperCase(locale) + word.slice(1);

/** The language of the panel, not of the browser, with the digits the console itself has. */
export const plainDigits = (locale: string) => `${locale}-u-nu-latn`;
