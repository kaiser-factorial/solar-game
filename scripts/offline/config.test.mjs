// Use a clean child environment and synthetic values only. No listening port.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.argv[2] !== '--fixture') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'moon-config-')));
  try {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--fixture', root], {
      env: { HOME: root, TMPDIR: root, TEMP: root, TMP: root },
      stdio: 'inherit',
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
} else {
  const root = process.argv[3];
  const { build, createServer, resolveConfig } = await import('vite');
  const configFile = fileURLToPath(new URL('../../vite.config.ts', import.meta.url));
  const options = { configFile, root, logLevel: 'silent' };
  const entry = join(root, 'probe.ts');
  const client = readFileSync(new URL('../../src/lib/config.ts', import.meta.url), 'utf8');
  writeFileSync(entry, client + '\nexport const exposed = import.meta.env;\n');
  writeFileSync(join(root, '.env'), 'VITE_FILE_SENTINEL=private_file_value\n');
  const ref = 'syntheticexampletest';
  const url = 'https://' + ref + '.supabase.co';
  const key = 'sb_publishable_synthetic_example';
  const pair = { VITE_SUPABASE_URL: url, VITE_SUPABASE_KEY: key };
  const optIn = { ...pair, MOON_TEST_PROJECT_REF: ref };
  const setEnv = env => {
    for (const name of [...Object.keys(optIn), 'VERCEL_ENV', 'GITHUB_WORKFLOW']) delete process.env[name];
    Object.assign(process.env, { MOON_STORY_CREW: 'First,Second', VITE_MISTRAL_API_KEY: 'private_process_value',
      VITE_SUPABASE_KEY_EXTRA: 'private_prefix_value', ...env });
  };

  async function verify(code, enabled) {
    assert.doesNotMatch(code, /private_(file|process|prefix)_value|VITE_MISTRAL|VITE_SUPABASE_KEY_EXTRA/);
    if (!enabled) assert.doesNotMatch(code, /supabase\.co|sb_publishable_/);
    const probe = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
    assert.equal(probe.exposed.MOON_CREW, null);
    assert.equal(probe.SUPABASE_URL, enabled ? url : '');
    assert.equal(probe.SUPABASE_KEY, enabled ? key : '');
    assert.deepEqual(Object.keys(probe.exposed).filter(k => k.startsWith('VITE_')), []);
  }

  for (const [label, env, enabled] of [
    ['offline default', {}, false],
    ['inherited values ignored', pair, false],
    ['isolated preview', { ...optIn, VERCEL_ENV: 'preview' }, true],
  ]) {
    setEnv(env);
    const dev = await createServer({ ...options, server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true } });
    try {
      assert.equal(dev.httpServer, null);
      await verify((await dev.transformRequest('/probe.ts')).code, enabled);
    } finally {
      await dev.close();
    }
    const built = await build({ ...options, build: { write: false, minify: false,
      lib: { entry, formats: ['es'], fileName: 'probe' } } });
    await verify([built].flat().at(0).output[0].code, enabled);
    console.log('PASS dev transform and build', label);
  }
  for (const [env, expected] of [
    [{}, ['First', 'Second']], [optIn, null], [{ VERCEL_ENV: 'preview' }, null],
    [{ GITHUB_WORKFLOW: 'Hosted' }, null],
  ]) {
    setEnv(env);
    const config = await resolveConfig({ ...options, mode: 'playtest' }, 'build');
    assert.deepEqual(JSON.parse(config.define['import.meta.env.MOON_CREW']), expected);
  }
  console.log('PASS private crew only in local offline playtest builds');
  for (const override of [
    { VITE_SUPABASE_URL: '' }, { VITE_SUPABASE_KEY: '' },
    { VITE_SUPABASE_URL: 'https://another.example.invalid' },
    { VITE_SUPABASE_KEY: 'sb_secret_synthetic_example' },
    { VERCEL_ENV: 'production' }, { GITHUB_WORKFLOW: 'Deploy to GitHub Pages' },
  ]) {
    setEnv({ ...optIn, ...override });
    await assert.rejects(resolveConfig(options, 'build'), /Test backend/);
  }
  console.log('PASS six rejected backend configurations');
}
