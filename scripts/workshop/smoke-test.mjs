#!/usr/bin/env node
// Post-deploy smoke test: the live site must serve the page and a version.json with the commit that was just deployed.
// Usage: node scripts/workshop/smoke-test.mjs <page-url> <expected-sha>

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function checkSite(baseUrl, expectedSha, { fetchImpl = fetch, attempts = 12, delayMs = 10_000, log = console.log } = {}) {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  let lastProblem = 'not checked';
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const page = await fetchImpl(base, { cache: 'no-store' });
      const versionResponse = await fetchImpl(`${base}version.json`, { cache: 'no-store' });
      if (!page.ok) lastProblem = `${base} answered ${page.status}`;
      else if (!(await page.text()).includes('Shipboard')) lastProblem = 'the page does not mention Shipboard';
      else if (!versionResponse.ok) lastProblem = `version.json answered ${versionResponse.status}`;
      else {
        const version = await versionResponse.json();
        if (version.sha === expectedSha) {
          log(`Smoke test passed: ${base} runs ${String(version.sha).slice(0, 7)}.`);
          return { ok: true, version };
        }
        lastProblem = `the site runs ${version.sha}, expected ${expectedSha}`;
      }
    } catch (error) {
      lastProblem = error.message;
    }
    log(`Attempt ${attempt}/${attempts}: ${lastProblem}`);
    if (attempt < attempts) await sleep(delayMs);
  }
  return { ok: false, problem: lastProblem };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  const [url, sha] = process.argv.slice(2);
  if (!url || !sha) {
    console.error('Usage: node scripts/workshop/smoke-test.mjs <page-url> <expected-sha>');
    process.exit(2);
  }
  const result = await checkSite(url, sha);
  if (!result.ok) {
    console.error(`Smoke test failed: ${result.problem}`);
    process.exit(1);
  }
}
