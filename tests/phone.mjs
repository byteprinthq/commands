// On a phone the box of buttons ends below a whole row, never in the middle of one: node tests/phone.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const high = css.match(/@media \(max-width: 767px\) and \(min-height: 40rem\) \{\s*\.cmdt-quick:not\(\.cmdt-quick-small\) \{ max-block-size: ([\d.]+)rem/);
assert.ok(high, 'no height for the buttons on a phone');
// Above .5rem, three rows of 2.5rem with .5rem between them, below .625rem.
assert.equal(Number(high[1]), 0.5 + 3 * 2.5 + 2 * 0.5 + 0.625);
assert.match(css, /\.cmdt-button[^{]*\{ min-block-size: 2\.5rem/);
console.log('phone: whole rows');
