import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function prepareSemanticAssets() {
  const {version, files} = JSON.parse(await readFile('src/semantic-assets.json'));
  for (const [name, asset] of Object.entries(files)) {
    const path = 'dist/semantic/' + version + '/' + name;
    const valid = bytes => bytes.length === asset.bytes && createHash('sha256').update(bytes).digest('hex') === asset.sha256;
    const local = await readFile(path).catch(() => null);
    if (local && valid(local)) continue;
    const response = await fetch(asset.url);
    if (!response.ok) throw Error('获取语义资源失败 ' + name);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!valid(bytes)) throw Error('语义资源校验失败 ' + name);
    await mkdir(dirname(path), {recursive:true});
    await writeFile(path, bytes);
  }
}
