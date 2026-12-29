#!/usr/bin/env node
// Prepares a workshop repository: labels, GitHub Pages (deploy from Actions) and a branch ruleset that requires
// a pull request, the "test" check, one approval and an automatic Copilot code review.
// Dry run by default; --apply makes the changes. The workflow approval check is advisory.

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PAGES_ENVIRONMENT, WORKFLOW_APPROVAL_SETTING, WORKSHOP_LABELS, workflowApprovalDetail } from './flow.mjs';
import { createGh, defaultRunner, parseFlags, readWorkflowApproval, repoInfo, requireAuth } from './gh.mjs';
import { ensureLabels } from './labels.mjs';

export const RULESET_NAME = 'Shipboard main branch';
export const REQUIRED_CHECK = 'test';
// The repository role id of Admin in a ruleset bypass list.
const ADMIN_ROLE_ID = 5;

const USAGE = `Usage: npm run setup -- [options]

Without --apply this is a dry run that prints what would change.
Module 0 setup also checks Copilot workflow approval. It never changes this policy.

Options:
  --apply            Create or update the labels, GitHub Pages and the ruleset
  --only list        Only these parts, comma separated: labels, pages, ruleset (default: all three)
  --solo             You work alone: let repository admins bypass the approval rule from the pull request page.
                     The pull request, the "${REQUIRED_CHECK}" check and the Copilot review stay required.
  --repo owner/name  Target repository (default: the current gh repository)
  --help             Show this help`;

export const PARTS = ['labels', 'pages', 'ruleset'];

export function parseParts(only) {
  if (!only) return [...PARTS];
  const parts = only.split(',').map((part) => part.trim()).filter(Boolean);
  const unknown = parts.filter((part) => !PARTS.includes(part));
  if (parts.length === 0 || unknown.length > 0) {
    throw new Error(`Unknown part: ${unknown.join(', ') || only}. Use ${PARTS.join(', ')}.`);
  }
  return PARTS.filter((part) => parts.includes(part));
}

export function buildRuleset({ solo = false } = {}) {
  return {
    name: RULESET_NAME,
    target: 'branch',
    enforcement: 'active',
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
    bypass_actors: solo ? [{ actor_id: ADMIN_ROLE_ID, actor_type: 'RepositoryRole', bypass_mode: 'pull_request' }] : [],
    rules: [
      { type: 'deletion' },
      { type: 'non_fast_forward' },
      {
        type: 'pull_request',
        parameters: {
          required_approving_review_count: 1,
          dismiss_stale_reviews_on_push: true,
          require_code_owner_review: false,
          require_last_push_approval: false,
          required_review_thread_resolution: true,
        },
      },
      {
        type: 'required_status_checks',
        parameters: {
          strict_required_status_checks_policy: false,
          required_status_checks: [{ context: REQUIRED_CHECK }],
        },
      },
      { type: 'copilot_code_review', parameters: { review_on_push: true, review_draft_pull_requests: true } },
    ],
  };
}

function describe(error) {
  const text = String(error.message).split('\n').pop();
  return text.length > 220 ? `${text.slice(0, 217)}...` : text;
}

function step(results, log, name, action) {
  try {
    const outcome = action();
    results.push({ step: name, status: outcome?.status ?? 'done', detail: outcome?.detail ?? '' });
  } catch (error) {
    results.push({ step: name, status: 'failed', detail: describe(error) });
  }
  const last = results.at(-1);
  log(`  ${last.status.padEnd(9)} ${name}${last.detail ? `: ${last.detail}` : ''}`);
}

function configurePages(gh, repo) {
  let pages = null;
  try {
    pages = gh.api('GET', `/repos/${repo}/pages`);
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  if (!pages) {
    gh.api('POST', `/repos/${repo}/pages`, { build_type: 'workflow' });
    return { detail: 'enabled, source: GitHub Actions' };
  }
  if (pages.build_type === 'workflow') return { status: 'unchanged', detail: 'already deploys from GitHub Actions' };
  gh.api('PUT', `/repos/${repo}/pages`, { build_type: 'workflow' });
  return { detail: 'source switched to GitHub Actions' };
}

function checkWorkflowApproval(gh, repo) {
  try {
    return { status: 'info', detail: workflowApprovalDetail(readWorkflowApproval(gh, repo)) };
  } catch (error) {
    return { status: 'warn', detail: `Could not check: ${describe(error)}. See ${WORKFLOW_APPROVAL_SETTING}.` };
  }
}

function configureRuleset(gh, repo, ruleset) {
  const existing = gh.api('GET', `/repos/${repo}/rulesets?per_page=100`)?.find((r) => r.name === ruleset.name);
  if (existing) {
    gh.api('PUT', `/repos/${repo}/rulesets/${existing.id}`, ruleset);
    return { detail: `updated ruleset ${existing.id}` };
  }
  const created = gh.api('POST', `/repos/${repo}/rulesets`, ruleset);
  return { detail: `created ruleset ${created?.id ?? ''}`.trim() };
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const options = parseFlags(argv, { values: ['--only'], switches: ['--solo'] });
  if (options.help) {
    log(USAGE);
    return { help: true };
  }
  const parts = parseParts(options.only);
  const checkApproval = parts.includes('labels') || parts.includes('pages');
  const ruleset = buildRuleset({ solo: Boolean(options.solo) });

  if (!options.apply) {
    log(`Dry run for ${options.repo ?? 'the current repository'}. Nothing is sent to GitHub.\n`);
    if (parts.includes('labels')) log(`Labels (${WORKSHOP_LABELS.length}): ${WORKSHOP_LABELS.map((l) => l.name).join(', ')}`);
    if (parts.includes('pages')) log(`GitHub Pages: build and deploy from GitHub Actions (environment ${PAGES_ENVIRONMENT})`);
    if (checkApproval) log('Copilot workflow approval: read-only check on --apply');
    if (parts.includes('ruleset')) {
      log(`Ruleset "${ruleset.name}" on the default branch:`);
      log(JSON.stringify(ruleset, null, 2));
    }
    log('\nRun again with --apply to make these changes.');
    return { apply: false, parts, ruleset };
  }

  const gh = createGh(deps.runner ?? defaultRunner);
  requireAuth(gh);
  const info = repoInfo(gh, options.repo);
  const { repo } = info;
  log(`Setting up ${repo} (${info.visibility.toLowerCase()}):`);
  const results = [];
  if (parts.includes('labels')) {
    step(results, log, 'Labels', () => {
      ensureLabels(gh, repo);
      return { detail: `${WORKSHOP_LABELS.length} created or updated` };
    });
  }
  if (parts.includes('pages')) step(results, log, 'GitHub Pages', () => configurePages(gh, repo));
  if (checkApproval) step(results, log, 'Copilot workflow approval', () => checkWorkflowApproval(gh, repo));
  if (parts.includes('ruleset')) step(results, log, `Ruleset "${ruleset.name}"`, () => configureRuleset(gh, repo, ruleset));

  const failed = results.filter((r) => r.status === 'failed');
  if (failed.length > 0) {
    log(`\n${failed.length} step(s) failed. Fix the cause (often a plan limit for private repositories or missing admin rights) and run again.`);
    log('The same settings can be made by hand: Settings > Pages, and Settings > Rulesets > Rulesets.');
    process.exitCode = 1;
  } else {
    log('\nDone. Check it with: npm run doctor');
  }
  return { apply: true, repo, results, ruleset };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`setup: ${error.message}`);
    process.exitCode = 1;
  }
}
