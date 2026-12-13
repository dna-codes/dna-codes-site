// Tell Bing (and the other IndexNow engines) which pages a deploy changed.
// Bing ignored a recrawl request for two weeks; IndexNow is the signal it acts on.
//
//   node scripts/indexnow.mjs diff     after `npm run build`, before deploy: compare each
//                                      sitemap URL in dist/ with the live page and print
//                                      the changed or new URLs as one JSON array
//   node scripts/indexnow.mjs submit   after deploy: send the URLs in $INDEXNOW_URLS
//
// The key is public by design: engines fetch /<key>.txt to check the sender owns the
// host. Both steps run in CI, which builds in UTC like the live site, so unchanged
// pages hash the same. A local diff in another time zone reports every dated page.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HOST = 'dna.codes';
const ORIGIN = `https://${HOST}`;
const KEY = '503dd25bfe30c2072135697ca6b6e242';
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const CONCURRENCY = 8;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

function sitemapUrls() {
  const files = readdirSync(dist).filter((f) => /^sitemap-\d+\.xml$/.test(f));
  return files.flatMap((f) =>
    [...readFileSync(join(dist, f), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  );
}

function distFile(url) {
  const path = decodeURIComponent(new URL(url).pathname);
  const file = join(dist, path.endsWith('/') ? `${path}index.html` : path);
  return existsSync(file) ? file : null;
}

async function changed(url) {
  const file = distFile(url);
  if (!file) return false;
  try {
    const res = await fetch(url, { redirect: 'manual' });
    if (res.status !== 200) return true; // new page, or one that used to redirect
    return sha(Buffer.from(await res.arrayBuffer())) !== sha(readFileSync(file));
  } catch {
    return false; // can't tell; don't ping on a network error
  }
}

async function diff() {
  const urls = sitemapUrls();
  const out = [];
  for (let i = 0; i < urls.length; i += CONCURRENCY) {
    const batch = urls.slice(i, i + CONCURRENCY);
    const flags = await Promise.all(batch.map(changed));
    batch.forEach((u, j) => flags[j] && out.push(u));
  }
  console.error(`indexnow: ${out.length} of ${urls.length} sitemap URLs changed`);
  console.log(JSON.stringify(out));
}

async function submit() {
  const urlList = JSON.parse(process.env.INDEXNOW_URLS || '[]').filter((u) => u.startsWith(`${ORIGIN}/`));
  if (!urlList.length) {
    console.log('indexnow: nothing changed, no ping');
    return;
  }
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `${ORIGIN}/${KEY}.txt`, urlList }),
  });
  console.log(`indexnow: submitted ${urlList.length} URLs, HTTP ${res.status}`);
  urlList.forEach((u) => console.log(`  ${u}`));
  if (res.status >= 400) process.exit(1); // 200 and 202 both mean accepted
}

const mode = process.argv[2];
if (mode === 'diff') await diff();
else if (mode === 'submit') await submit();
else {
  console.error('usage: node scripts/indexnow.mjs diff|submit');
  process.exit(2);
}
