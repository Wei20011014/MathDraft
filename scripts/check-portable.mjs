import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const html = await readFile('release/MathDraft.html', 'utf8');
// The bundle itself may contain literal "<script" text. Only the module wrapper
// and its closing tag are structural HTML; embedded closing tags are escaped.
assert.equal((html.match(/<script type="module">/g) ?? []).length, 1, 'One embedded module');
assert.equal((html.match(/<\/script>/g) ?? []).length, 1, 'Embedded strings cannot close the module');
assert.ok(!/<script\b[^>]*\bsrc=/.test(html), 'No external scripts');
assert.ok(!/<link\b[^>]*rel="stylesheet"/.test(html), 'No external style sheets');
assert.ok((html.match(/data:font\/woff2/g) ?? []).length >= 10, 'Math fonts must be embedded');
const code = html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1];
assert.ok(code && code.length > 100_000, 'Bundled editor code must be present');
const result = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: code, encoding: 'utf8' });
assert.equal(result.status, 0, `Embedded module syntax: ${result.stderr}`);
console.log('Portable HTML verified: embedded editor, styles, fonts and valid JavaScript.');
