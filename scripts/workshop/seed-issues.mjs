#!/usr/bin/env node
// Creates the workshop's seed issues from workshop/seed-issues.json.
// Dry run by default; --apply creates each issue unless one with the same title already exists.

import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createGh, defaultRunner, parseFlags, requireAuth } from './gh.mjs';

export const SEED_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'workshop', 'seed-issues.json');
const VERDICTS = ['ready', 'needs-info', 'blocked'];

const USAGE = `Usage: npm run seed -- [options]

Without --apply this is a dry run that prints the issues.
Seed issues are created without labels: the analyst adds them. Set up the issue-analyst workflow (Module 1)
first, then seed, so the analysis starts when the issue is opened.

Options:
  --apply            Create the issues that do not exist yet (matched by exact title)
  --only key,key     Only these issues, by key (for example blank-title,due-date)
  --repo owner/name  Target repository (default: the current gh repository)
  --help             Show this help`;

export function loadSeedIssues(path = SEED_PATH) {
  const { issues } = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(issues)) throw new Error('seed-issues.json needs an issues array');
  for (const issue of issues) {
    if (!/^[a-z][a-z0-9-]*$/.test(issue.key ?? '')) throw new Error(`Invalid key: ${issue.key}`);
    if (!issue.title?.trim() || !issue.body?.trim()) throw new Error(`Issue ${issue.key} needs a title and a body`);
    if (!Array.isArray(issue.labels)) throw new Error(`Issue ${issue.key} needs a labels array`);
    if (!VERDICTS.includes(issue.expected)) throw new Error(`Issue ${issue.key} needs an expected verdict: ${VERDICTS.join(', ')}`);
  }
  return issues;
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const options = parseFlags(argv, { values: ['--only'] });
  if (options.help) {
    log(USAGE);
    return { help: true };
  }
  let issues = loadSeedIssues(deps.seedPath);
  if (options.only) {
    const keys = options.only.split(',').map((key) => key.trim()).filter(Boolean);
    const unknown = keys.filter((key) => !issues.some((issue) => issue.key === key));
    if (unknown.length > 0) throw new Error(`Unknown issue keys: ${unknown.join(', ')}`);
    issues = issues.filter((issue) => keys.includes(issue.key));
  }
  if (!options.apply) {
    log(`Dry run for ${options.repo ?? 'the current repository'}. Nothing is sent to GitHub.\n`);
    for (const issue of issues) log(`  ${issue.key.padEnd(15)} ${issue.expected.padEnd(11)} ${issue.title}`);
    log(`\n${issues.length} issues. Run again with --apply to create them.`);
    return { apply: false, created: [], skipped: [], issues };
  }
  const gh = createGh(deps.runner ?? defaultRunner);
  requireAuth(gh);
  const repoArgs = options.repo ? ['--repo', options.repo] : [];
  const existing = new Set(
    gh.json(['issue', 'list', ...repoArgs, '--state', 'all', '--limit', '1000', '--json', 'title']).map((issue) => issue.title),
  );
  const created = [];
  const skipped = [];
  for (const issue of issues) {
    if (existing.has(issue.title)) {
      skipped.push(issue.key);
      log(`Skipped ${issue.key}: an issue titled "${issue.title}" already exists.`);
      continue;
    }
    const labelArgs = issue.labels.flatMap((label) => ['--label', label]);
    const url = gh.call(['issue', 'create', ...repoArgs, '--title', issue.title, '--body', issue.body, ...labelArgs]).trim();
    created.push(issue.key);
    log(`Created ${issue.key}: ${url}`);
  }
  log(`\nCreated ${created.length}, skipped ${skipped.length}.`);
  return { apply: true, created, skipped, issues };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`seed: ${error.message}`);
    process.exitCode = 1;
  }
}
