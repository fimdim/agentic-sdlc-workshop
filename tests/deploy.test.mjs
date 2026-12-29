import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkSite } from '../scripts/workshop/smoke-test.mjs';
import { buildVersion, formatBuildTime } from '../scripts/workshop/stamp-version.mjs';

const ROOT = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');

test('buildVersion stamps the commit, the UTC time and the run URL', () => {
  const version = buildVersion(
    { GITHUB_SHA: 'abc1234def', GITHUB_RUN_ID: '42', GITHUB_REPOSITORY: 'octo/board', GITHUB_SERVER_URL: 'https://github.com' },
    new Date('2026-03-04T05:06:07Z'),
  );
  assert.deepEqual(version, { sha: 'abc1234def', builtAt: '2026-03-04 05:06 UTC', run: 'https://github.com/octo/board/actions/runs/42' });
  assert.equal(formatBuildTime(new Date('2026-03-04T05:06:07Z')), '2026-03-04 05:06 UTC');
});

test('buildVersion outside Actions is a local build', () => {
  assert.deepEqual(buildVersion({}), { sha: 'local', builtAt: null, run: null });
});

function fakeSite({ html = '<h1>Shipboard</h1>', sha = 'abc', status = 200 } = {}) {
  return async (url) => {
    if (String(url).endsWith('version.json')) return { ok: status === 200, status, json: async () => ({ sha }) };
    return { ok: status === 200, status, text: async () => html };
  };
}

test('checkSite passes when the live site runs the deployed commit', async () => {
  const result = await checkSite('https://example.test/board', 'abc', { fetchImpl: fakeSite(), attempts: 1, log: () => {} });
  assert.equal(result.ok, true);
});

test('checkSite fails with the reason when the commit or the page is wrong', async () => {
  const wrongSha = await checkSite('https://example.test/', 'abc', { fetchImpl: fakeSite({ sha: 'old' }), attempts: 1, log: () => {} });
  assert.equal(wrongSha.ok, false);
  assert.match(wrongSha.problem, /expected abc/);
  const wrongPage = await checkSite('https://example.test/', 'abc', { fetchImpl: fakeSite({ html: 'nope' }), attempts: 1, log: () => {} });
  assert.match(wrongPage.problem, /Shipboard/);
  const down = await checkSite('https://example.test/', 'abc', { fetchImpl: fakeSite({ status: 404 }), attempts: 1, log: () => {} });
  assert.match(down.problem, /404/);
});

test('ci.yml has a test job and deploy.yml deploys through the github-pages environment', () => {
  const ci = read('.github/workflows/ci.yml');
  assert.match(ci, /^\s{2}test:\n\s{4}name: test$/m);
  assert.match(ci, /pull_request:/);
  const deploy = read('.github/workflows/deploy.yml');
  assert.match(deploy, /name: github-pages/);
  assert.match(deploy, /uses: actions\/deploy-pages@/);
  assert.match(deploy, /smoke-test\.mjs/);
  assert.match(deploy, /github\.event\.repository\.private/);
  assert.match(deploy, /needs: preflight\n\s+if: \$\{\{ needs\.preflight\.outputs\.deploy == 'true' \}\}/);
});
