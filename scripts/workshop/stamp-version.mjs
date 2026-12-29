#!/usr/bin/env node
// Writes site/version.json for a deployment: the commit, the build time and the workflow run.
// Runs in deploy.yml; locally it stamps "local" unless GITHUB_SHA is set.

import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const VERSION_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'site', 'version.json');

export function formatBuildTime(date) {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export function buildVersion(env = process.env, now = new Date()) {
  const sha = env.GITHUB_SHA || 'local';
  const run =
    env.GITHUB_RUN_ID && env.GITHUB_REPOSITORY
      ? `${env.GITHUB_SERVER_URL ?? 'https://github.com'}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`
      : null;
  return { sha, builtAt: sha === 'local' ? null : formatBuildTime(now), run };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  const version = buildVersion();
  writeFileSync(VERSION_FILE, `${JSON.stringify(version, null, 2)}\n`);
  console.log(`Stamped ${VERSION_FILE}: ${version.sha}`);
  console.log(readFileSync(VERSION_FILE, 'utf8'));
}
