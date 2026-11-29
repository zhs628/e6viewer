import { execFileSync } from 'node:child_process';
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { zipSync } from 'fflate';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

// Only project source belongs in the public archive and its history.
const paths = [
  '.gitignore', '.github/workflows/pages.yml', 'scripts/retain-pages-release.mjs', 'README.md', 'build.mjs', 'package.json', 'package-lock.json',
  'scripts/theme-revisions.py', 'scripts/semantic-assets.mjs', 'src/tag-snapshot.js', 'src/tag-snapshot.workertext', 'src/live-tag-themes.js', 'src/semantic.workertext',
  'src/semantic-assets.json', 'src/semantic-head.json', 'src/post-tag-revisions.json.gz', 'scripts/evaluation/score.py', 'scripts/evaluation/validation-100.txt', 'scripts/evaluation/confirmation-200.txt', 'scripts/evaluation/final-200.txt', 'scripts/evaluation/encounters-200.txt', 'scripts/evaluation/uniform-retest.txt', 'scripts/evaluation/encounter-retest.txt', 'scripts/evaluation/common-100.txt', 'scripts/evaluation/common-80.txt',
  'scripts/evaluation/post-sample.txt', 'scripts/source-archive.mjs', 'scripts/build-tag-themes.py', 'scripts/theme_inference.py', 'scripts/theme_semantics.py', 'src/app.css', 'src/app.js', 'src/app.webmanifest',
  'src/category-tabs.js', 'src/recommendation.js', 'src/discovery-scenes.js', 'src/recommendation-lab.js', 'src/media-engagement.js', 'src/recommendation-tags.json.gz', 'src/icon-192.png', 'src/index.html', 'src/model.js', 'src/comment-dtext.js', 'src/post-details.js', 'src/post-tag-themes.js', 'src/post-tag-themes.json.gz', 'src/search.js', 'src/storage.js',
  'src/sw.js', 'src/tag-expression.js', 'src/tag-wiki.js', 'src/update.js'
];
const archiveDate = new Date(2000, 0, 1);

export async function sourceArchive() {
  const work = process.cwd();
  const temporary = await mkdtemp(join(tmpdir(), 'e6viewer-source-'));
  const repo = join(temporary, 'e6viewer');
  const env = { ...process.env, TZ:'UTC', GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:'/dev/null' };
  const run = (program, args, cwd, input, extraEnv) => execFileSync(program, args, {
    cwd, input, stdio:['pipe', 'pipe', 'pipe'], env:{ ...env, ...extraEnv }, maxBuffer:64 * 1024 * 1024
  });
  const git = (...args) => run('git', args, repo);
  async function archiveFiles(directory) {
    const files = [];
    for (const entry of await readdir(join(temporary, directory), { withFileTypes:true })) {
      const path = directory + '/' + entry.name;
      if (entry.isDirectory()) files.push(...await archiveFiles(path));
      else if (entry.isFile()) files.push(path);
    }
    return files;
  }
  try {
    await mkdir(repo);
    git('init', '--quiet', '--initial-branch=main', '--template=');
    const ref = run('git', ['rev-parse', '--symbolic-full-name', 'HEAD'], work).toString().trim();
    const history = run('git', ['fast-export', '--refspec=' + ref + ':refs/heads/main', 'HEAD', '--', ...paths], work);
    run('git', ['fast-import', '--quiet'], repo, history);
    git('reset', '--quiet', 'main');

    // Assemble the build's actual source, including any work pending commit.
    for (const path of paths) {
      const input = join(work, path);
      if (!(await lstat(input)).isFile()) throw Error('Invalid source file: ' + path);
      const destination = join(repo, path);
      await mkdir(dirname(destination), { recursive:true });
      await copyFile(input, destination);
    }
    git('add', '--all');
    if (git('status', '--porcelain').length) {
      const date = git('show', '-s', '--format=%cI', 'HEAD').toString().trim();
      run('git', ['-c', 'user.name=e6viewer', '-c', 'user.email=source@e6viewer.local',
        'commit', '--quiet', '-m', 'Source snapshot for this build'], repo, undefined,
        { GIT_AUTHOR_DATE:date, GIT_COMMITTER_DATE:date },
      );
    }
    await rm(join(repo, '.git/logs'), { recursive:true, force:true });
    await rm(join(repo, '.git/ORIG_HEAD'), { force:true });
    await rm(join(repo, '.git/COMMIT_EDITMSG'), { force:true });
    git('repack', '-a', '-d');
    await rm(join(repo, '.git/index'), { force:true });
    // Replace temporary filesystem stat fields with an index built from HEAD.
    git('read-tree', 'HEAD');
    const files = (await archiveFiles('e6viewer')).sort();
    const entries = await Promise.all(files.map(async path => [path, await readFile(join(temporary, path))]));
    return Buffer.from(zipSync(Object.fromEntries(entries), { mtime:archiveDate }));
  } finally {
    await rm(temporary, { recursive:true, force:true });
  }
}
