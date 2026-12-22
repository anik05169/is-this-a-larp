import assert from 'node:assert/strict';
import test from 'node:test';
import { ask, QuotaError } from '../lib/gemini.js';

const fail = (status, message, wait) => Object.assign(new Error(message), { status, headers: new Headers(wait ? { 'retry-after': wait } : {}) });
const client = (reply) => {
  const tried = [];
  return { tried, interactions: { create: async ({ model }) => { tried.push(model); return reply(model, tried.length); } } };
};
const opts = () => ({ signal: AbortSignal.timeout(5000) });
const daily = () => { throw fail(429, 'limit: 20 requests per day', '900'); };

test('moves to the next model and skips one that is out for the day', async () => {
  const c = client((m) => (m === 'a' ? daily() : `ok ${m}`));
  assert.equal(await ask(c, { models: ['a', 'b'] }, {}, opts()), 'ok b');
  assert.equal(await ask(c, { models: ['a', 'b'] }, {}, opts()), 'ok b');
  assert.deepEqual(c.tried, ['a', 'b', 'b']);
});

test('waits and retries when the only usable model is overloaded', async () => {
  const waits = [];
  const c = client((m, n) => { if (m === 'c') daily(); if (n < 3) throw fail(503, 'busy', '0.1'); return 'ok'; });
  assert.equal(await ask(c, { models: ['c', 'd'] }, {}, { ...opts(), onWait: (s) => waits.push(s) }), 'ok');
  assert.equal(waits.length, 1);
});

test('says so when every model is out for the day, and never retries a bad key', async () => {
  await assert.rejects(ask(client(daily), { models: ['e', 'f'] }, {}, opts()), QuotaError);
  const c = client(() => { throw fail(400, 'API key not valid'); });
  await assert.rejects(ask(c, { models: ['g', 'h'] }, {}, opts()), /API key/);
  assert.equal(c.tried.length, 1);
});
