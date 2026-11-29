import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const root = new URL(process.env.PAGES_URL.replace(/\/?$/, '/'));
const current = JSON.parse(await readFile('dist/release.json'));
const response = await fetch(new URL('release.json?protocol=3', root), { redirect:'error' });
if (response.status === 404) process.exit(0);
if (!response.ok) throw Error('读取上一公开版本失败 ' + response.status);
const previous = await response.json();
if (previous.id === current.id) {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'unchanged=true\n');
  process.exit(0);
}
if (!/^[a-f0-9]{16}$/.test(previous.id)) throw Error('上一公开版本 ID 无效');

const releaseRoot = 'releases/' + previous.id + '/';
const assets = [previous.source, previous.taxonomy].filter(Boolean);
const files = [...previous.files, ...assets, ...assets.flatMap(asset => asset.parts ?? [])];
for (const file of files) {
  const releaseFile = file.path.startsWith(releaseRoot) &&
    /^[a-z0-9][a-z0-9.-]*$/.test(file.path.slice(releaseRoot.length));
  const chunk = /^[a-f0-9]{64}$/.test(file.sha256) &&
    file.path === 'update-parts/' + file.sha256 + '.bin';
  if (!releaseFile && !chunk) throw Error('上一公开版本资源路径无效 ' + file.path);
  const path = 'dist/' + file.path;
  const valid = bytes => createHash('sha256').update(bytes).digest('hex') === file.sha256;
  const existing = await readFile(path).catch(() => null);
  if (existing && valid(existing)) continue;
  const download = await fetch(new URL(file.path, root), { redirect:'error' });
  if (!download.ok) throw Error('读取上一公开版本资源失败 ' + file.path);
  const bytes = Buffer.from(await download.arrayBuffer());
  if (!valid(bytes)) throw Error('上一公开版本资源校验失败 ' + file.path);
  await mkdir(dirname(path), { recursive:true });
  await writeFile(path, bytes);
}
await writeFile('dist/' + releaseRoot + 'release.json', JSON.stringify(previous, null, 2) + '\n');
