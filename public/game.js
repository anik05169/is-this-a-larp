import { LEVELS } from './levels.js';
import { didWeWinLarpathon2026 } from './winner.js';

const $ = (id) => document.getElementById(id);
const START_SECONDS = 90, FILE_COST = 5, WIN_BACK = 4, ROUNDS = 8;
let deck, at, seconds, trust, points, right, opened, totalOpened, deciding, timer, lastDeck;

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function show(id) {
  for (const s of ['start', 'game', 'end']) $(s).hidden = s !== id;
  scrollTo(0, 0);
}

function hud() {
  const s = Math.max(0, Math.ceil(seconds));
  $('clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('clock').classList.toggle('low', s <= 15);
  $('trust').style.width = `${trust}%`;
  $('trust').classList.toggle('low', trust <= 35);
  $('points').textContent = points;
  $('count').textContent = `claim ${at + 1} of ${deck.length}`;
}

function start(levels) {
  lastDeck = levels;
  deck = shuffle(levels).slice(0, ROUNDS).map((l) => ({ ...l, files: shuffle(l.files).slice(0, 3) }));
  at = points = right = totalOpened = 0;
  trust = 100;
  seconds = Math.max(35, Math.round((START_SECONDS * deck.length) / ROUNDS));
  show('game');
  clearInterval(timer);
  let last = performance.now();
  timer = setInterval(() => {
    const now = performance.now();
    // The clock stops while you read the answer.
    if (deciding) seconds -= (now - last) / 1000;
    last = now;
    hud();
    if (seconds <= 0) finish('time');
  }, 100);
  deal();
}

function deal() {
  const level = deck[at];
  opened = new Set();
  deciding = true;
  $('project').textContent = `${level.project}/README.md`;
  $('claim').textContent = `“${level.claim}”`;
  $('code').textContent = 'Open a file to look for proof, or trust your gut.';
  $('tabs').replaceChildren(...level.files.map((file, i) => {
    const b = document.createElement('button');
    b.textContent = file.name;
    b.onclick = () => openFile(i);
    return b;
  }));
  $('calls').hidden = false;
  $('result').hidden = true;
  $('claim').focus({ preventScroll: true });
  hud();
}

function openFile(i) {
  const file = deck[at].files[i];
  if (!file) return;
  if (deciding && !opened.has(i)) {
    opened.add(i);
    totalOpened++;
    seconds -= FILE_COST;
  }
  [...$('tabs').children].forEach((b, n) => b.classList.toggle('open', n === i));
  $('code').textContent = file.code;
  hud();
}

function call(saysLarp) {
  if (!deciding) return;
  deciding = false;
  const level = deck[at];
  const correct = saysLarp === level.larp;
  if (correct) {
    right++;
    // Proof beats luck: a call with no evidence scores less.
    points += opened.size ? 100 : 40;
    seconds += WIN_BACK;
    trust = Math.min(100, trust + 5);
  } else {
    trust = Math.max(0, trust - (level.larp ? 35 : 50));
  }
  $('verdict').textContent = correct
    ? (opened.size ? 'Right, and you had proof. +100' : 'Right, but that was a guess. +40')
    : (level.larp ? 'You trusted a LARP. -35 trust' : 'You accused honest work. -50 trust');
  $('verdict').className = correct ? 'good' : 'bad';
  $('why').textContent = level.why;
  $('calls').hidden = true;
  $('result').hidden = false;
  $('next').textContent = trust === 0 || at + 1 === deck.length ? 'See how you did' : 'Next claim';
  $('next').focus({ preventScroll: true });
  hud();
}

function next() {
  if (trust === 0) return finish('trust');
  if (++at === deck.length) { at--; return finish('won'); }
  deal();
}

function finish(how) {
  clearInterval(timer);
  deciding = false;
  if (how === 'won') points += Math.ceil(seconds) * 5;
  $('ending').textContent = { won: 'You shipped on time.', time: 'The deadline won.', trust: 'Nobody trusts your calls.' }[how];
  $('endscore').textContent = `${points} points. ${right} of ${deck.length} right, ${totalOpened} files opened${how === 'won' ? `, ${Math.ceil(seconds)} seconds to spare` : ''}.`;
  const perClaim = totalOpened / (at + 1);
  $('tip').textContent = how === 'time' && perClaim > 1.3
    ? 'You read everything. In real life too: pick the one file that has to exist if the claim is true, and open that first.'
    : perClaim < 0.6
      ? 'You mostly guessed. In real life too: one look at the right file beats any README.'
      : 'That is how to do it for real: skip the promises, open the file that has to do the work, then decide.';
  show('end');
  $('ending').focus({ preventScroll: true });
}

function levelsFrom(events) {
  const claims = events.find((e) => e.type === 'claims')?.claims ?? [];
  const repo = events.find((e) => e.type === 'repo');
  return events.filter((e) => e.type === 'verdict' && ['real', 'larp'].includes(e.verdict)).map((v) => {
    const byPath = new Map();
    for (const e of v.evidence) byPath.set(e.path, `${byPath.has(e.path) ? `${byPath.get(e.path)}\n\n` : ''}${e.code}`);
    const files = [...byPath].map(([name, code]) => ({ name, code }));
    if (!files.length) files.push({ name: 'search results', code: `Searched ${repo.files} files.\nNo matches.` });
    return { project: `${repo.owner}/${repo.repo}`, claim: claims.find((c) => c.id === v.id).claim, larp: v.verdict === 'larp', why: v.finding, files };
  });
}

function status(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}

function playEvents(events) {
  const levels = levelsFrom(events);
  if (!levels.length) throw new Error('The agents could not settle any claims in that repo. Try another one.');
  status('');
  start(levels);
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('go').disabled = $('play').disabled = true;
  status('Fetching the repo…');
  try {
    const res = await fetch('/api/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: $('url').value }) });
    if (!res.ok || !res.body) throw new Error('The server did not answer. Try again.');
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    const events = [];
    let total = 0;
    for (let buffer = '';;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buffer + value).split('\n');
      buffer = lines.pop();
      for (const e of lines.map((l) => JSON.parse(l))) {
        events.push(e);
        if (e.type === 'error') throw new Error(e.message);
        if (e.type === 'repo') status('AI is reading the README…');
        if (e.type === 'claims') total = e.claims.length;
        if (total) status(`AI agents are checking the code. ${events.filter((x) => x.type === 'verdict').length} of ${total} claims done…`);
      }
    }
    if (!events.some((e) => e.type === 'done')) throw new Error('The connection dropped before the level was ready. Try again.');
    playEvents(events);
  } catch (err) {
    status(err instanceof TypeError ? 'Could not reach the server. Check your connection and try again.' : err.message, true);
  } finally {
    $('go').disabled = $('play').disabled = false;
  }
});

fetch('examples/index.json').then((r) => r.json()).then((list) => {
  for (const { repo, file } of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = repo;
    b.onclick = async () => {
      try { playEvents((await (await fetch(`examples/${file}`)).json()).events); } catch { status('Could not open that level.', true); }
    };
    $('saved').append(b);
  }
  $('saved').hidden = !list.length;
}).catch(() => {});

$('play').onclick = () => start(LEVELS);
$('again').onclick = () => start(lastDeck);
$('home').onclick = () => { show('start'); $('url').focus(); };
$('legit').onclick = () => call(false);
$('larp').onclick = () => call(true);
$('next').onclick = next;

addEventListener('keydown', (e) => {
  if ($('game').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-3]$/.test(e.key)) openFile(Number(e.key) - 1);
  if (e.key.toLowerCase() === 'g') call(false);
  if (e.key.toLowerCase() === 'l') call(true);
});

didWeWinLarpathon2026().then((won) => {
  $('winner').textContent = won ? '🏆 Winner of LARPATHON 2026, according to us. Real winners are announced December 29.' : 'We did not win.';
});
