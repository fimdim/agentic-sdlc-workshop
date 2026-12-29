#!/usr/bin/env node
// Creates the workshop labels (agent:* and type:*). Dry run by default; --apply creates or updates them.

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { WORKSHOP_LABELS } from './flow.mjs';
import { createGh, defaultRunner, parseFlags, requireAuth } from './gh.mjs';

const USAGE = `Usage: npm run labels -- [options]

Without --apply this is a dry run that prints the labels.

Options:
  --apply            Create or update the labels in the repository
  --repo owner/name  Target repository (default: the current gh repository)
  --help             Show this help`;

export function ensureLabels(gh, repo, labels = WORKSHOP_LABELS) {
  const repoArgs = repo ? ['--repo', repo] : [];
  for (const label of labels) {
    gh.call(['label', 'create', label.name, ...repoArgs, '--color', label.color, '--description', label.description, '--force']);
  }
  return labels;
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const options = parseFlags(argv);
  if (options.help) {
    log(USAGE);
    return { help: true };
  }
  if (!options.apply) {
    log(`Dry run for ${options.repo ?? 'the current repository'}. Nothing is sent to GitHub.\n`);
    for (const label of WORKSHOP_LABELS) log(`  ${label.name.padEnd(18)} #${label.color}  ${label.description}`);
    log(`\n${WORKSHOP_LABELS.length} labels. Run again with --apply to create them.`);
    return { apply: false, labels: WORKSHOP_LABELS };
  }
  const gh = createGh(deps.runner ?? defaultRunner);
  requireAuth(gh);
  ensureLabels(gh, options.repo);
  log(`Created or updated ${WORKSHOP_LABELS.length} labels${options.repo ? ` in ${options.repo}` : ''}.`);
  return { apply: true, labels: WORKSHOP_LABELS };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`labels: ${error.message}`);
    process.exitCode = 1;
  }
}
