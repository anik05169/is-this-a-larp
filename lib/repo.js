import { gunzipSync } from 'node:zlib';

const MAX_DOWNLOAD = 40 * 1024 * 1024;
const MAX_UNPACKED = 250 * 1024 * 1024;
const MAX_FILE = 400 * 1024;
const SKIP_DIR = /(^|\/)(node_modules|\.git|dist|build|vendor|\.next|coverage|__pycache__)\//;
const SKIP_FILE = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Cargo\.lock|\.min\.(js|css)|\.map|\.svg)$/i;
const DOC_FILE = /(\.(md|mdx|rst|txt|adoc)$)|(^|\/)(docs?|LICENSE|CHANGELOG)(\/|$)/i;

export class UserError extends Error {}

export function parseRepoUrl(input) {
  const m = String(input ?? '').trim()
    .match(/^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/);
  if (!m || /^\.+$/.test(m[2])) throw new UserError('That is not a GitHub repo link. Use the form github.com/owner/repo.');
  return { owner: m[1], repo: m[2] };
}

export const isDoc = (path) => DOC_FILE.test(path);

const cstr = (buf) => {
  const end = buf.indexOf(0);
  return buf.toString('utf8', 0, end < 0 ? buf.length : end);
};

function paxFields(buf) {
  const out = {};
  for (let i = 0; i < buf.length;) {
    const space = buf.indexOf(32, i);
    const len = Number(buf.toString('utf8', i, space));
    if (space < 0 || !len) break;
    const record = buf.toString('utf8', space + 1, i + len - 1);
    const eq = record.indexOf('=');
    out[record.slice(0, eq)] = record.slice(eq + 1);
    i += len;
  }
  return out;
}

// GitHub archives carry the commit SHA in the global pax header, so one
// download gives us every file plus a permanent ref to link evidence to.
export function readTar(tar) {
  const files = new Map();
  let sha = null, longPath = null, skipped = 0;
  for (let at = 0; at + 512 <= tar.length;) {
    const head = tar.subarray(at, at + 512);
    if (head[0] === 0) break;
    const size = parseInt(cstr(head.subarray(124, 136)).trim(), 8) || 0;
    const type = String.fromCharCode(head[156]);
    const body = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    if (type === 'g') { sha = paxFields(body).comment ?? sha; continue; }
    if (type === 'x') { longPath = paxFields(body).path ?? null; continue; }
    if (type === 'L') { longPath = cstr(body); continue; }
    const prefix = cstr(head.subarray(345, 500));
    const full = longPath ?? (prefix ? `${prefix}/` : '') + cstr(head.subarray(0, 100));
    longPath = null;
    if (type !== '0' && type !== '\0') continue;
    const path = full.slice(full.indexOf('/') + 1);
    if (SKIP_DIR.test(path) || SKIP_FILE.test(path) || size > MAX_FILE || body.subarray(0, 8000).includes(0)) {
      skipped++;
      continue;
    }
    files.set(path, body.toString('utf8').replace(/\r\n/g, '\n'));
  }
  return { files, sha, skipped };
}

export async function fetchRepo({ owner, repo }, signal) {
  const res = await fetch(`https://codeload.github.com/${owner}/${repo}/tar.gz/HEAD`, { signal });
  if (res.status === 404) throw new UserError('GitHub has no public repo at that address. Check the spelling, or make the repo public.');
  if (!res.ok) throw new UserError(`GitHub would not send that repo (status ${res.status}). Try again in a minute.`);
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.length;
    if (total > MAX_DOWNLOAD) throw new UserError('That repo is over 40 MB compressed, which is too big to check here.');
    chunks.push(chunk);
  }
  let tar;
  try {
    tar = gunzipSync(Buffer.concat(chunks), { maxOutputLength: MAX_UNPACKED });
  } catch {
    throw new UserError('That repo is too big to unpack and check here.');
  }
  const out = readTar(tar);
  const readmePath = [...out.files.keys()].find((p) => /^readme(\.[a-z]+)?$/i.test(p));
  if (!readmePath) throw new UserError('That repo has no README at its root, so there are no claims to check.');
  return { owner, repo, ...out, readmePath, readme: out.files.get(readmePath) };
}
