import assert from 'node:assert/strict';
import test from 'node:test';
import { checkEvidence, locate, objection, score } from '../lib/evidence.js';
import { parseRepoUrl, readTar } from '../lib/repo.js';

const repo = {
  owner: 'a', repo: 'b', sha: 'abc',
  files: new Map([['src/ai.js', 'function rate() {\n  // TODO: real model\n  return Math.random();\n}\n'], ['README.md', 'Uses a real model.']]),
};

test('accepts the usual ways to write a repo link', () => {
  for (const s of ['https://github.com/a/b', 'github.com/a/b.git', 'a/b', 'https://github.com/a/b/tree/main/src', 'https://github.com/a/b?tab=readme'])
    assert.deepEqual(parseRepoUrl(s), { owner: 'a', repo: 'b' });
  for (const s of ['', 'hello', 'https://evil.com/a/b', 'https://github.com/a', 'a/..', undefined])
    assert.throws(() => parseRepoUrl(s), String(s));
});

test('takes line numbers from the file and ignores whitespace', () => {
  assert.deepEqual(locate(repo.files.get('src/ai.js'), '// TODO: real model\nreturn Math.random();'), { start: 2, end: 3 });
  assert.equal(locate(repo.files.get('src/ai.js'), 'return callGemini();'), null);
});

test('rejects invented quotes and files', () => {
  const { verified, rejected } = checkEvidence(repo, [
    { path: 'src/ai.js', quote: 'return Math.random();', why: 'random' },
    { path: 'src/ai.js', quote: 'await gemini.interactions.create()', why: 'made up' },
    { path: 'src/nope.js', quote: 'return Math.random();', why: 'made up' },
  ]);
  assert.equal(verified.length, 1);
  assert.match(verified[0].url, /blob\/abc\/src\/ai\.js\?plain=1#L3-L3$/);
  assert.equal(rejected.length, 2);
});

test('a README cannot prove itself', () => {
  const docs = checkEvidence(repo, [{ path: 'README.md', quote: 'Uses a real model.', why: 'says so' }]);
  assert.match(objection('real', docs, 5), /actual code/);
  assert.match(objection('larp', { verified: [], rejected: [] }, 1), /two separate searches/);
  assert.equal(objection('larp', { verified: [], rejected: [] }, 2), null);
  assert.equal(objection('larp', { verified: [], rejected: [] }, 0, true), null);
});

test('scores only claims that were settled', () => {
  assert.equal(score([{ verdict: 'real' }, { verdict: 'larp' }, { verdict: 'unknown' }]), 50);
  assert.equal(score([{ verdict: 'unknown' }]), null);
});

test('stops cleanly on an empty archive', () => {
  assert.equal(readTar(Buffer.alloc(1024)).files.size, 0);
});
