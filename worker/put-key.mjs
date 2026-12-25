// Upload the admin 정답표 to Worker secrets KEY_1, KEY_2, ... (run from worker/).
//   node put-key.mjs ~/path/answers_key_for_secret.json            -> wrangler secret put, values go through stdin only
//   node put-key.mjs ~/path/answers_key_for_secret.json --dry-run  -> only names and sizes, nothing uploaded
// The file is [{t, h, r}, ...]. A section bigger than one secret allows is split by rows into consecutive KEY_n
// with the same title; the worker joins them back (keySections in src/state.js). Contents are never printed.
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

const [file, flag] = process.argv.slice(2);
if (!file) { console.error('usage: node put-key.mjs <answers.json> [--dry-run]'); process.exit(1); }
const LIMIT = 4800; // Cloudflare secret values are at most 5 KiB
const size = o => Buffer.byteLength(JSON.stringify(o));

const parts = [];
for (const s of JSON.parse(readFileSync(file, 'utf8'))) {
  if (!s || typeof s.t !== 'string' || !Array.isArray(s.h) || !Array.isArray(s.r)) { console.error('bad section (needs t, h, r)'); process.exit(1); }
  let cur = {t: s.t, h: s.h, r: []};
  for (const row of s.r) {
    if (cur.r.length && size({...cur, r: [...cur.r, row]}) > LIMIT) { parts.push(cur); cur = {t: s.t, h: s.h, r: []}; }
    cur.r.push(row);
  }
  if (size(cur) > LIMIT) { console.error('one row is too big for a secret'); process.exit(1); }
  parts.push(cur);
}

parts.forEach((p, i) => {
  const name = 'KEY_' + (i + 1);
  console.log(`${name}: section "${p.t.slice(0, 12)}…" ${p.r.length} rows, ${size(p)} bytes`);
  if (flag === '--dry-run') return;
  const r = spawnSync('npx', ['wrangler', 'secret', 'put', name], {input: JSON.stringify(p), stdio: ['pipe', 'ignore', 'inherit']});
  if (r.status !== 0) { console.error(name + ' failed'); process.exit(1); }
});
console.log(`${parts.length} secrets: KEY_1..KEY_${parts.length}. Any KEY_n above ${parts.length} left from before would show as extra sections: delete it.`);
