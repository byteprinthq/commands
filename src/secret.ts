const FIRST = /^\/?(?:[\w-]+:)?(?:login|log|l|register|reg|unregister|changepass(?:word)?|changepw|2fa|totp|auth)(?:\s|$)/i;
const WORDS = /password|passwort|passwd|passcode|passphrase|(?:\b|_)(?:pass|pwd)(?:\b|_)|secret|token|api[_-]?key/i;

/** Looks like a line with a password in it. Such lines are not remembered. */
export const holdsSecret = (line: string): boolean => FIRST.test(line.trim()) || WORDS.test(line);
