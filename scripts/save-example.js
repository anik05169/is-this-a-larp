// Runs a real check against the local server and saves it for the front page.
// Usage: npm run save -- owner/repo
import { readFile, writeFile } from 'node:fs/promises';

const base = process.env.BASE || 'http://localhost:3000';
const res = await fetch(`${base}/api/check`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: process.argv[2] }),
});
const events = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
const repo = events.find((e) => e.type === 'repo');
const verdicts = events.filter((e) => e.type === 'verdict');
if (!events.some((e) => e.type === 'done')) throw new Error(`Not saved: ${events.at(-1).message ?? 'unfinished'}`);
if (verdicts.some((v) => v.verdict === 'unknown' && !v.read.length)) throw new Error('Not saved: some claims were never checked. Run it again.');
const name = `${repo.owner}-${repo.repo}`.toLowerCase();
const keep = events.filter((e) => ['repo', 'claims', 'verdict', 'done'].includes(e.type));
await writeFile(`public/examples/${name}.json`, JSON.stringify({ checked: new Date().toISOString(), events: keep }, null, 1));
const index = JSON.parse(await readFile('public/examples/index.json', 'utf8').catch(() => '[]'));
if (!index.some((e) => e.file === `${name}.json`)) index.push({ repo: `${repo.owner}/${repo.repo}`, file: `${name}.json` });
await writeFile('public/examples/index.json', JSON.stringify(index, null, 1));
console.log(`Saved ${name}: ${events.at(-1).score}% LARP. ${verdicts.map((v) => v.verdict).join(', ')}`);
