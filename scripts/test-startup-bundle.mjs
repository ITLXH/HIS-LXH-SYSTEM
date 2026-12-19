import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const assets = join(process.argv[2] || 'dist', 'assets');
const files = readdirSync(assets).filter(name => /^his-ui-.*\.json$/.test(name));
assert.equal(files.length, 1);
const {version, templates} = JSON.parse(readFileSync(join(assets, files[0]), 'utf8'));
assert.equal(files[0], 'his-ui-' + version + '.json');
assert.ok(templates['/partials/views/opd.html']);
for (const [url, html] of Object.entries(templates)) {
  assert.match(url, /^\/partials\/(views\/|modals\/)?[\w-]+\.html$/);
  assert.doesNotMatch(url, /\/(ipd_|opd_observation)/);
  assert.equal(html, readFileSync('public' + url, 'utf8'));
}
console.log(Object.keys(templates).length, 'public templates verified');
