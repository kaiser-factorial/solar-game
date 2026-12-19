import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const suite = fileURLToPath(new URL('../profiles.test.cjs', import.meta.url));
const required = [
  /^verified v1 account /,
  /^verified account B /,
  / does not adopt or schedule uploads$/,
  /^failed login /,
  /^delayed auth lookup /,
  /^changed verified account /,
  /^account slots /,
  /^restore needs /,
  /^cross-tab sign-out /,
];
const pattern = required.map(rule => rule.source).join('|');

function checkCoverage(tap) {
  // With no matching cases, Node can report the test file itself as a pass.
  // Count only named, executed cases. Skipped and TODO lines carry a directive.
  const passed = [...tap.matchAll(/^ok \d+ - ([^#\r\n]+)\r?$/gm)].map(match => match[1]);
  for (const rule of required) {
    assert.ok(passed.some(name => rule.test(name)), 'No passing offline profile case for ' + rule);
  }
  return passed.length;
}

test('an empty, skipped or file-only result cannot satisfy the auth guard', () => {
  for (const output of [
    '', 'ok 1 - scripts/profiles.test.cjs',
    'ok 1 - verified v1 account check # SKIP', 'ok 1 - verified v1 account check # TODO',
  ]) {
    assert.throws(() => checkCoverage(output), /No passing offline profile case.*verified v1 account/);
  }
});

test('offline login, local saves, account isolation and stale session handling', t => {
  // The existing suite runs game code in a VM with an SDK double. Pass no
  // inherited backend configuration, preloads or caller-selected test flags.
  const result = spawnSync(process.execPath, [
    '--test', '--test-reporter=tap', '--test-name-pattern=' + pattern, suite,
  ], { env: {}, encoding: 'utf8', timeout: 30_000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const count = checkCoverage(result.stdout);
  t.diagnostic(count + ' synthetic profile cases passed. No live auth or database checks.');
});
