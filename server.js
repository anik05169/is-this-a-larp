import express from 'express';
import { fileURLToPath } from 'node:url';
import { extractClaims, investigate } from './lib/agents.js';
import { score } from './lib/evidence.js';
import { createClient, pool, QuotaError } from './lib/gemini.js';
import { fetchRepo, parseRepoUrl, UserError } from './lib/repo.js';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));
app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));

// Every visitor shares one Gemini quota, so limit how many one visitor can start.
const HOURLY_LIMIT = Number(process.env.HOURLY_LIMIT || 5);
const AGENTS_AT_ONCE = Number(process.env.AGENTS_AT_ONCE || 3);
const visits = new Map();
function overLimit(ip) {
  const now = Date.now();
  const recent = (visits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= HOURLY_LIMIT) return true;
  visits.set(ip, [...recent, now]);
  return false;
}

function explain(err) {
  if (err instanceof UserError) return err.message;
  if (err?.name === 'AbortError' || err?.name === 'TimeoutError') return 'The check ran out of time. Try a smaller repo.';
  if (err instanceof QuotaError) return 'This app has used up its Gemini quota for today. Try again tomorrow.';
  if (err?.status === 429) return 'Gemini is rate limiting this app. Wait a minute, then try again.';
  if (err?.status === 401 || err?.status === 403 || /api key/i.test(err?.message)) return 'Gemini rejected the API key. Check GEMINI_API_KEY on the server.';
  if (err?.status >= 500) return 'Gemini is having trouble right now. Try again in a minute.';
  return 'Something broke on our side. Try again.';
}

app.post('/api/check', async (req, res) => {
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  const signal = AbortSignal.any([gone.signal, AbortSignal.timeout(280_000)]);
  const send = (event) => { if (!res.writableEnded && !res.destroyed) res.write(JSON.stringify(event) + '\n'); };

  try {
    const target = parseRepoUrl(req.body?.url);
    if (!process.env.GEMINI_API_KEY) throw new UserError('This server has no Gemini API key yet. Set GEMINI_API_KEY and restart it.');
    if (overLimit(req.ip)) throw new UserError(`You have used your ${HOURLY_LIMIT} checks for this hour. Come back later.`);
    const client = createClient();

    const repo = await fetchRepo(target, signal);
    send({ type: 'repo', owner: repo.owner, repo: repo.repo, sha: repo.sha, files: repo.files.size, skipped: repo.skipped });
    const claims = await extractClaims(client, repo, {
      signal, onWait: (seconds) => send({ type: 'waiting', seconds }),
    });
    send({ type: 'claims', claims });

    const results = await pool(claims, AGENTS_AT_ONCE, async (claim) => {
      let result;
      try {
        result = await investigate(client, repo, claim, (step) => send({ type: 'step', id: claim.id, ...step }), signal);
      } catch (err) {
        if (gone.signal.aborted) throw err;
        console.error(`claim ${claim.id}:`, err.message);
        result = { verdict: 'unknown', finding: `This check failed. ${explain(err)}`, evidence: [], searched: [], read: [] };
      }
      send({ type: 'verdict', id: claim.id, ...result });
      return result;
    });
    send({ type: 'done', score: score(results) });
  } catch (err) {
    if (!gone.signal.aborted) {
      if (!(err instanceof UserError)) console.error(err?.message);
      send({ type: 'error', message: explain(err) });
    }
  }
  res.end();
});

if (!process.env.VERCEL) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Is This a LARP? is at http://localhost:${port}`));
}

export default app;
