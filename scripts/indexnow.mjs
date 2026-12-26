// Tells search engines that support IndexNow (Bing, Yandex and others, not Google) about posts that went live recently.
// Usage: node scripts/indexnow.mjs [--dry-run] [--now=<ISO date-time>]
// --dry-run prints what would be sent. --now acts as if the script ran at that moment.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = 'blogs.shrikrishnan.me';
const SITE = `https://${HOST}`;
// The key is public by design: it must also be served as /<key>.txt (see public/).
const KEY = '17e27daf49aa4ec3b3f6642659f0b781';
// Shorter than a day, so the 08:05 run does not send yesterday's post again; long enough for a delayed run.
const WINDOW_HOURS = 20;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dryRun = process.argv.includes('--dry-run');
const nowArg = process.argv.find((arg) => arg.startsWith('--now='));
const now = nowArg ? new Date(nowArg.slice('--now='.length)) : new Date();
if (Number.isNaN(now.valueOf())) throw new Error('--now is not a valid date-time.');

const keyFile = join(root, 'public', `${KEY}.txt`);
if (!existsSync(keyFile) || readFileSync(keyFile, 'utf8').trim() !== KEY) {
  throw new Error(`public/${KEY}.txt is missing or does not hold the key.`);
}

const frontMatter = (text) => text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
const field = (block, name) => block.match(new RegExp(`^${name}:\\s*(.+?)\\s*$`, 'm'))?.[1].replace(/^["']|["']$/g, '');

const postsDir = join(root, 'src', 'content', 'posts');
const since = now.valueOf() - WINDOW_HOURS * 3600 * 1000;
const urls = [];
for (const file of readdirSync(postsDir).filter((name) => /\.mdx?$/.test(name))) {
  const block = frontMatter(readFileSync(join(postsDir, file), 'utf8'));
  if (field(block, 'draft') === 'true') continue;
  const stamps = ['pubDate', 'updatedDate'].map((name) => field(block, name)).filter(Boolean).map((value) => new Date(value).valueOf());
  const latest = Math.max(...stamps);
  // Posts that are still in the future are not published yet, so they are not sent.
  if (latest <= now.valueOf() && latest > since) urls.push(`${SITE}/posts/${file.replace(/\.mdx?$/, '')}/`);
}

if (urls.length === 0) {
  console.log(`No post went live or changed in the last ${WINDOW_HOURS} hours, so there is nothing to send.`);
  process.exit(0);
}

const payload = { host: HOST, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: [`${SITE}/`, ...urls.sort()] };
console.log(`URLs to send (${payload.urlList.length}):\n${payload.urlList.join('\n')}`);
if (dryRun) process.exit(0);

// The deploy has just finished; give the key file a moment to appear on the site.
for (let attempt = 1; attempt <= 12; attempt += 1) {
  const answer = await fetch(payload.keyLocation).catch(() => null);
  if (answer?.ok && (await answer.text()).trim() === KEY) break;
  if (attempt === 12) console.warn('The key file is not reachable yet; sending anyway.');
  else await new Promise((resolve) => setTimeout(resolve, 5000));
}

const response = await fetch('https://api.indexnow.org/IndexNow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify(payload)
});
console.log(`IndexNow answered ${response.status}.`);
if (!response.ok) process.exitCode = 1;
