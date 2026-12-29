#!/usr/bin/env node
// Puts the repository back to a clean start between runs: closes open seed issues, closes open Copilot pull
// requests and deletes the copilot/* branches. Merged work and every other issue are never touched.
// Dry run by default; --apply makes the changes.

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { COPILOT_ASSIGNEE_PATTERN } from './flow.mjs';
import { createGh, defaultRunner, parseFlags, repoInfo, requireAuth } from './gh.mjs';
import { loadSeedIssues } from './seed-issues.mjs';

const USAGE = `Usage: npm run reset -- [options]

Without --apply this is a dry run that lists what would be closed or deleted.

Options:
  --apply            Close the open seed issues and Copilot pull requests, and delete the copilot/* branches
  --repo owner/name  Target repository (default: the current gh repository)
  --help             Show this help`;

const isCopilotBranch = (name) => name.startsWith('copilot/');

export function planReset(gh, repo, seedTitles) {
  const issues = gh
    .json(['issue', 'list', '--repo', repo, '--state', 'open', '--limit', '1000', '--json', 'number,title'])
    .filter((issue) => seedTitles.has(issue.title));
  const prs = gh
    .json(['pr', 'list', '--repo', repo, '--state', 'open', '--limit', '1000', '--json', 'number,title,headRefName,author'])
    .filter((pr) => isCopilotBranch(pr.headRefName) || COPILOT_ASSIGNEE_PATTERN.test(pr.author?.login ?? ''));
  const refs = gh
    .call(['api', '--paginate', `repos/${repo}/git/matching-refs/heads/copilot/`, '--jq', '.[].ref'])
    .split(/\r?\n/)
    .map((ref) => ref.trim())
    .filter(Boolean)
    .map((ref) => ref.replace(/^refs\/heads\//, ''));
  const branches = [...new Set([...refs, ...prs.map((pr) => pr.headRefName).filter(isCopilotBranch)])];
  return { issues, prs, branches };
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const options = parseFlags(argv);
  if (options.help) {
    log(USAGE);
    return { help: true };
  }
  const gh = createGh(deps.runner ?? defaultRunner);
  requireAuth(gh);
  const { repo } = repoInfo(gh, options.repo);
  const seedTitles = new Set(loadSeedIssues(deps.seedPath).map((issue) => issue.title));
  const plan = planReset(gh, repo, seedTitles);

  log(`${options.apply ? 'Resetting' : 'Dry run for'} ${repo}.`);
  log(`\nOpen seed issues to close (${plan.issues.length}):`);
  for (const issue of plan.issues) log(`  #${issue.number} ${issue.title}`);
  log(`\nOpen Copilot pull requests to close (${plan.prs.length}):`);
  for (const pr of plan.prs) log(`  #${pr.number} ${pr.title} (${pr.headRefName})`);
  log(`\ncopilot/* branches to delete (${plan.branches.length}):`);
  for (const branch of plan.branches) log(`  ${branch}`);

  if (!options.apply) {
    log('\nNothing was changed. Run again with --apply to do it.');
    return { apply: false, ...plan };
  }
  for (const issue of plan.issues) {
    gh.call(['issue', 'close', String(issue.number), '--repo', repo, '--reason', 'not planned', '--comment', 'Closed by npm run reset.']);
  }
  for (const pr of plan.prs) {
    gh.call(['pr', 'close', String(pr.number), '--repo', repo, '--comment', 'Closed by npm run reset.']);
  }
  const deleted = [];
  for (const branch of plan.branches) {
    try {
      gh.call(['api', '-X', 'DELETE', `repos/${repo}/git/refs/heads/${branch}`]);
      deleted.push(branch);
    } catch (error) {
      // A branch can already be gone: closing its pull request may have deleted it.
      if (error.status !== 422 && error.status !== 404) throw error;
    }
  }
  log(`\nClosed ${plan.issues.length} issues and ${plan.prs.length} pull requests, deleted ${deleted.length} branches.`);
  return { apply: true, ...plan, deleted };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`reset: ${error.message}`);
    process.exitCode = 1;
  }
}
