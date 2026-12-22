import { isDoc } from './repo.js';

const squash = (s) => s.replace(/\s+/g, ' ').trim();

// Finds a quote in a file, ignoring whitespace differences. The line numbers
// come from the file itself, never from the model.
export function locate(text, quote) {
  const want = squash(quote);
  if (want.length < 6) return null;
  const chars = [], lines = [];
  let line = 1, gap = true;
  for (const c of text) {
    if (/\s/.test(c)) {
      if (!gap) { chars.push(' '); lines.push(line); gap = true; }
      if (c === '\n') line++;
    } else {
      for (let i = 0; i < c.length; i++) { chars.push(c[i]); lines.push(line); }
      gap = false;
    }
  }
  const at = chars.join('').indexOf(want);
  if (at < 0) return null;
  return { start: lines[at], end: lines[at + want.length - 1] };
}

export function checkEvidence(repo, items) {
  const verified = [], rejected = [];
  for (const item of items) {
    const text = repo.files.get(item.path);
    const found = text === undefined ? null : locate(text, item.quote);
    if (!found) {
      rejected.push({ ...item, reason: text === undefined ? 'no such file' : 'quote is not in that file' });
      continue;
    }
    const code = text.split('\n').slice(found.start - 1, found.end).join('\n');
    const path = item.path.split('/').map(encodeURIComponent).join('/');
    verified.push({
      path: item.path, why: item.why, code, ...found, doc: isDoc(item.path),
      url: `https://github.com/${repo.owner}/${repo.repo}/blob/${repo.sha ?? 'HEAD'}/${path}?plain=1#L${found.start}-L${found.end}`,
    });
  }
  return { verified, rejected };
}

// Returns why a verdict cannot stand, or null when it can.
export function objection(verdict, { verified, rejected }, searches, sawAll = false) {
  if (rejected.length) {
    return `These quotes failed the check: ${rejected.map((r) => `${r.path} (${r.reason})`).join('; ')}. Copy quotes exactly from read_file output, without line numbers.`;
  }
  if ((verdict === 'real' || verdict === 'partial') && !verified.some((e) => !e.doc)) {
    return `"${verdict}" needs at least one quote from actual code. Documentation is not evidence.`;
  }
  if (verdict === 'larp' && searches < 2 && !sawAll) {
    return 'Calling something a LARP needs at least two separate searches first.';
  }
  return null;
}

export function score(results) {
  const weight = { real: 0, partial: 0.5, larp: 1 };
  const judged = results.filter((r) => r.verdict in weight);
  if (!judged.length) return null;
  return Math.round((100 * judged.reduce((n, r) => n + weight[r.verdict], 0)) / judged.length);
}
