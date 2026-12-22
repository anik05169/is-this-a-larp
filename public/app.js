import { didWeWinLarpathon2026 } from './winner.js';

const $ = (id) => document.getElementById(id);
const LABEL = { real: 'Real', partial: 'Partial', larp: 'LARP', unknown: "Can't tell" };

// Repo text is untrusted, so everything goes in as text, never as HTML.
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const plain = (markdown) => markdown.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').replace(/^\s*[-*#]+\s+/, '');

let rows, repo, tally, summary;

function headline(score) {
  if (score === null) return 'The repo alone could not settle it.';
  if (score === 0) return 'Not a LARP. It does what it says.';
  if (score < 35) return 'Mostly real, with some costume.';
  if (score < 70) return 'Half of this is a costume.';
  return 'This is a LARP.';
}

function status(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}

function verdictView(v) {
  const box = el('div', { className: v.verdict }, el('span', { className: 'verdict', textContent: LABEL[v.verdict] }), el('p', { className: 'finding', textContent: v.finding }));
  for (const e of v.evidence) {
    const lines = e.start === e.end ? `${e.start}` : `${e.start}-${e.end}`;
    box.append(el('figure', {},
      el('figcaption', {}, el('a', { href: e.url, target: '_blank', rel: 'noopener', textContent: `${e.path}:${lines}` }), el('div', { textContent: e.why })),
      el('pre', { tabIndex: 0, textContent: e.code })));
  }
  if (v.searched.length || v.read.length) {
    box.append(el('details', {},
      el('summary', { textContent: `How it was checked: ${count(v.searched.length, 'search', 'searches')}, ${count(v.read.length, 'file')} read` }),
      el('ul', { className: 'trail' },
        ...v.searched.map((t) => el('li', { textContent: `searched ${t.join(', ')}` })),
        ...v.read.map((p) => el('li', { textContent: `read ${p}` })))));
  }
  return box;
}

const on = {
  repo(e) {
    repo = `${e.owner}/${e.repo}`;
    status(`Reading the README of ${repo}…`);
    $('meta').textContent = `${repo}${e.sha ? ` at ${e.sha.slice(0, 7)}` : ''}. ${e.files} files searched${e.skipped ? `, ${e.skipped} binary, generated or very large files skipped` : ''}.`;
  },
  waiting(e) { status(`Gemini is busy. Trying again in ${e.seconds} seconds…`); },
  claims(e) {
    $('report').hidden = false;
    $('headline').textContent = `Checking ${e.claims.length} ${e.claims.length === 1 ? 'claim' : 'claims'}…`;
    status('');
    for (const c of e.claims) {
      const trail = el('ul', { className: 'trail' }, el('li', { textContent: 'Waiting for an agent…' }));
      const does = el('div', {}, trail);
      rows.set(c.id, { trail, does });
      $('claims').append(el('li', {}, el('div', {}, el('h3', { textContent: c.claim }), el('blockquote', { textContent: `“${plain(c.quote)}”` })), does));
    }
  },
  step(e) {
    const { trail } = rows.get(e.id);
    trail.append(el('li', { textContent: e.tool === 'rejected' || e.tool === 'wait' ? e.text : `${e.tool === 'search' ? 'searching' : 'reading'} ${e.text}` }));
    while (trail.children.length > 4) trail.firstChild.remove();
  },
  verdict(e) {
    tally[e.verdict]++;
    rows.get(e.id).does.replaceChildren(verdictView(e));
  },
  done(e) {
    const counts = Object.keys(LABEL).filter((k) => tally[k]).map((k) => `${tally[k]} ${LABEL[k]}`).join(', ');
    if (e.score !== null) $('score').replaceChildren(`${e.score}%`, el('span', { textContent: 'LARP' }));
    $('headline').textContent = headline(e.score);
    summary = `${repo}: ${e.score === null ? 'no score' : `${e.score}% LARP`} (${counts})`;
    $('copy').hidden = false;
  },
  error(e) { throw new Error(e.message); },
};

function reset() {
  rows = new Map();
  tally = { real: 0, partial: 0, larp: 0, unknown: 0 };
  $('claims').replaceChildren();
  $('score').textContent = '';
  $('report').hidden = $('copy').hidden = true;
}

async function showSaved(file) {
  try {
    const saved = await (await fetch(`examples/${file}`)).json();
    reset();
    for (const event of saved.events) on[event.type](event);
    status(`Saved result from a real check on ${new Date(saved.checked).toLocaleString()}. Use the box above to run a new one.`);
  } catch {
    status('Could not open that saved result.', true);
  }
}

fetch('examples/index.json').then((r) => r.json()).then((list) => {
  for (const { repo: name, file } of list) $('examples').append(el('button', { type: 'button', textContent: name, onclick: () => showSaved(file) }));
  $('examples').hidden = !list.length;
}).catch(() => {});

didWeWinLarpathon2026().then((won) => {
  $('winner').textContent = won ? '🏆 Winner of LARPATHON 2026, according to us. Real winners are announced December 29.' : 'We did not win.';
});

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  reset();
  $('go').disabled = true;
  status('Fetching the repo…');
  let finished = false;
  try {
    const res = await fetch('/api/check', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: $('url').value }),
    });
    if (!res.ok || !res.body) throw new Error('The server did not answer. Try again.');
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    for (let buffer = '';;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buffer + value).split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const message = JSON.parse(line);
        on[message.type]?.(message);
        finished ||= message.type === 'done';
      }
    }
    if (!finished) throw new Error('The connection dropped before the check finished. Try again.');
  } catch (err) {
    status(err instanceof TypeError ? 'Could not reach the server. Check your connection and try again.' : err.message, true);
    if (!$('report').hidden) $('headline').textContent = 'The check did not finish.';
  } finally {
    $('go').disabled = false;
  }
});

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(summary);
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = 'Could not copy';
  }
  setTimeout(() => { $('copy').textContent = 'Copy result'; }, 1500);
});
