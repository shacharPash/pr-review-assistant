import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, copyFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'review setup with spaces '));
  t.after(() => rm(root, { recursive: true, force: true }));

  const bin = join(root, 'bin');
  await mkdir(bin);
  await mkdir(join(root, 'node_modules'));
  await writeFile(join(root, 'package-lock.json'), '{}');
  await copyFile(new URL('./setup.mjs', import.meta.url), join(bin, 'setup.mjs'));
  await writeFile(join(bin, 'prepare-extension.mjs'), 'console.log("extension prepared");');

  const npm = join(root, 'fake npm.mjs');
  await writeFile(npm, `
    import { appendFileSync } from 'node:fs';
    appendFileSync('npm-calls.jsonl', JSON.stringify(process.argv.slice(2)) + '\\n');
    if (process.env.FAIL_INSTALL === '1') process.exit(7);
  `);
  const setup = (extraEnv = {}) => exec(process.execPath, [join(bin, 'setup.mjs')], {
    cwd: tmpdir(), env: { ...process.env, npm_execpath: npm, ...extraEnv },
  });

  return { root, setup, calls: () => readFile(join(root, 'npm-calls.jsonl'), 'utf8') };
}

test('reuses dependencies until the lockfile or runtime fingerprint changes and prepares Chrome each time', async (t) => {
  const { root, setup, calls } = await fixture(t);
  assert.match((await setup()).stdout, /extension prepared/);
  assert.match((await setup()).stdout, /Dependencies are ready\.[\s\S]*extension prepared/);
  assert.equal(await calls(), '["ci"]\n');

  await writeFile(join(root, 'package-lock.json'), '{"lockfileVersion":3}');
  await setup();
  await writeFile(join(root, 'node_modules/.pra-install'), 'different runtime');
  await setup();
  assert.equal(await calls(), '["ci"]\n'.repeat(3));
});

test('a failed dependency install is retried on the next launch', async (t) => {
  const { setup, calls } = await fixture(t);
  await assert.rejects(setup({ FAIL_INSTALL: '1' }), { code: 7 });
  assert.match((await setup()).stdout, /extension prepared/);
  assert.equal(await calls(), '["ci"]\n'.repeat(2));
});

test('the production entry point selects static serving without shell environment syntax', async () => {
  const { stdout } = await exec(process.execPath, [
    '--import', new URL('./production.mjs', import.meta.url).href,
    '--eval', 'console.log(process.env.NODE_ENV)',
  ], { env: { ...process.env, NODE_ENV: 'development' } });
  assert.equal(stdout.trim(), 'production');
});
