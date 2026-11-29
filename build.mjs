import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { mkdir, readFile, writeFile, cp } from 'node:fs/promises';
import { sourceArchive } from './scripts/source-archive.mjs';

import { prepareSemanticAssets } from './scripts/semantic-assets.mjs';

await prepareSemanticAssets();
const names = ['index.html', 'app.js', 'app.css', 'update.js', 'model.js', 'app.webmanifest', 'icon-192.png'];
const hash = value => createHash('sha256').update(value).digest('hex');
const bundled = await build({
  entryPoints: ['src/app.js'], bundle: true, write: false, format: 'esm',
  target: 'safari16', external: ['./model.js', './update.js'],
  loader:{'.workertext':'text'}, minify: true, legalComments: 'inline'
});
const raw = await Promise.all(names.map(name => name === 'app.js'
  ? Buffer.from(bundled.outputFiles[0].contents) : readFile('src/' + name)));
const source = await sourceArchive();
const sourceHash = hash(source);
const taxonomyName = 'recommendation-tags.json.gz';
const [recommendationIndex, themeIndex] = await Promise.all(
  [taxonomyName, 'post-tag-themes.json.gz'].map(name => readFile('src/' + name))
);
const recommendationData = JSON.parse(gunzipSync(recommendationIndex));
recommendationData.postTagThemes = JSON.parse(gunzipSync(themeIndex));
recommendationData.postTagRevisions = JSON.parse(gunzipSync(await readFile('src/post-tag-revisions.json.gz')));
const taxonomy = gzipSync(JSON.stringify(recommendationData), { level:9 });
const id = hash(Buffer.concat([...raw, Buffer.from(sourceHash), taxonomy])).slice(0, 16);
const path = 'releases/' + id;
let publishedAt;
try { publishedAt = JSON.parse(await readFile('dist/' + path + '/release.json')).publishedAt; } catch {}
publishedAt ??= new Date().toISOString();
const versioned = (name, data) => {
  if (name === 'index.html') return data.toString()
    .replace('<html ', '<html data-build="' + id + '" data-built-at="' + Date.parse(publishedAt) + '" ')
    .replaceAll(/\.\/(app\.js|app\.css|app\.webmanifest|icon-192\.png)/g, './' + path + '/$1');
  if (name === 'app.webmanifest') return data.toString().replaceAll('"./"', '"../../"');
  return data;
};
await mkdir('dist/' + path, { recursive: true });
const sourcePath = path + '/e6viewer-source.zip';
const manifest = { id, publishedAt, files: [],
  source: { path: sourcePath, sha256: sourceHash, size: source.length },
  taxonomy: { path:path + '/' + taxonomyName, sha256:hash(taxonomy), size:taxonomy.length } };
const partBytes = 1024 * 1024;
await mkdir('dist/update-parts', { recursive:true });
for (const [asset, bytes] of [[manifest.source, source], [manifest.taxonomy, taxonomy]]) {
  await writeFile('dist/' + asset.path, bytes);
  asset.parts = [];
  for (let start = 0; start < bytes.length; start += partBytes) {
    const part = bytes.subarray(start, start + partBytes);
    const sha256 = hash(part);
    const path = 'update-parts/' + sha256 + '.bin';
    await writeFile('dist/' + path, part);
    asset.parts.push({ path, sha256, size:part.length });
  }
}
for (let i = 0; i < names.length; i++) {
  const data = versioned(names[i], raw[i]);
  const file = path + '/' + (names[i] === 'index.html' ? 'shell.bin' : names[i]);
  await writeFile('dist/' + file, data);
  manifest.files.push({ path: file, sha256: hash(data) });
  if (names[i] === 'index.html') await writeFile('dist/index.html', data);
}
await cp('src/sw.js', 'dist/sw.js');
const release = JSON.stringify(manifest, null, 2) + '\n';
await writeFile('dist/' + path + '/release.json', release);
await writeFile('dist/release.json', release);
console.log('Release ' + id);
