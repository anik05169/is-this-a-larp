import { GoogleGenAI } from '@google/genai';
import { askGroq, groqCanTake, isGroq, startedOnGroq } from './groq.js';

// On the free tier Helium is sharper but tightly limited, and Flash-Lite allows
// far more requests. So Helium does the one call that picks claims (Flash-Lite
// steps in if it is busy) and Flash-Lite does the many investigation calls.
const AGENT_MODEL = process.env.AGENT_MODEL || 'gemini-3.5-flash-lite';
const CLAIMS_MODEL = process.env.CLAIMS_MODEL || 'gemini-helium';
const BACKUP_MODEL = process.env.BACKUP_MODEL || 'gemini-3.1-flash-lite';
const GROQ = ['groq:openai/gpt-oss-120b', 'groq:qwen/qwen3.8-27b'];
export const AGENT = { models: [AGENT_MODEL, BACKUP_MODEL, ...GROQ], thinking: 'medium' };
export const CLAIMS = { models: [CLAIMS_MODEL, AGENT_MODEL, BACKUP_MODEL, ...GROQ], thinking: 'low' };

export const createClient = () => new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export class QuotaError extends Error {}

const isDailyLimit = (err) => err?.status === 429 && /per ?day/i.test(`${err.message} ${err.body ?? ''}`);

// Gemini says how long to wait in a header or in the error body.
function waitSeconds(err, attempt) {
  const told = Number(err.headers?.get?.('retry-after')) || Number(/"retryDelay":\s*"([\d.]+)s"/.exec(err.body ?? '')?.[1]);
  return Math.min(told || 2 * 2 ** attempt, 60) + Math.random();
}

const pause = (seconds, signal) => new Promise((resolve, reject) => {
  signal.throwIfAborted();
  const stop = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, seconds * 1000);
  signal.addEventListener('abort', stop, { once: true });
});

const REQUEST_TIMEOUT = 20_000;
const usedUp = new Map(); // model -> when its daily quota comes back

// Tries each model in turn and moves on when one is overloaded, stalled or out
// of quota. Waits only after every usable model has failed.
export async function ask(client, { models, thinking }, request, { signal, onWait }) {
  let error;
  // Groq only takes requests that fit its free tier, and Gemini will not
  // continue a conversation Groq started.
  if (!groqCanTake(request)) models = models.filter((m) => !isGroq(m));
  else if (startedOnGroq(request.input)) models = models.filter(isGroq);
  for (let round = 0; round < 5; round++) {
    const usable = models.filter((m) => !(usedUp.get(m) > Date.now()));
    if (!usable.length) break;
    for (const model of usable) {
      const slow = AbortSignal.timeout(REQUEST_TIMEOUT);
      try {
        const either = AbortSignal.any([signal, slow]);
        if (isGroq(model)) return await askGroq(model, request, either);
        return await client.interactions.create({
          model,
          store: false,
          ...request,
          generation_config: { thinking_level: thinking, ...request.generation_config },
        }, { signal: either, maxRetries: 0 });
      } catch (err) {
        signal.throwIfAborted();
        console.warn(`${model}: ${slow.aborted ? 'too slow' : `${err?.status} ${String(err?.message).slice(0, 200)}`}`);
        if (!slow.aborted && err?.status !== 429 && err?.status !== 413 && !isGroq(model) && !(err?.status >= 500)) throw err;
        if (isDailyLimit(err)) usedUp.set(model, Date.now() + (Number(err.headers?.get?.('retry-after')) || 3600) * 1000);
        else error = err;
      }
    }
    if (!error) continue;
    const seconds = waitSeconds(error, round);
    onWait?.(Math.round(seconds));
    await pause(seconds, signal);
  }
  if (models.length && models.every((m) => usedUp.get(m) > Date.now())) throw new QuotaError('daily Gemini quota used up');
  throw error ?? new Error('no model could take this request');
}

// Runs jobs a few at a time and keeps results in order.
export async function pool(items, size, job) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await job(items[i]);
    }
  }));
  return results;
}
