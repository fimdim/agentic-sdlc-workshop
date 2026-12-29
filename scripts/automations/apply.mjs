#!/usr/bin/env node
// Creates, updates, or removes the workshop's shared Copilot automation: the weekly factory report (Module 5).
// Dry run by default: prints the plan without calling GitHub.

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { validateDefinition } from './catalog.mjs';
import {
  AUTOMATION_TYPE,
  GROUP_DESCRIPTION,
  GROUP_NAME,
  REPORT_NAME,
  buildPayloads,
  defaultReadPrompt,
} from './definitions.mjs';
import {
  createGh,
  defaultRunner,
  ensureGroupNamed,
  getAutomation,
  joinGroup,
  leaveGroup,
  listAutomations,
  listGroups,
} from './github.mjs';
import { verifySaved } from './snapshot.mjs';
import { WORKSHOP_LABELS } from '../workshop/flow.mjs';
import { repoInfo, requireAuth } from '../workshop/gh.mjs';

const USAGE = `Usage: npm run automations -- [options]

Without --apply, --remove, or --labels-only this is a dry run that prints the labels, group, and payload.
The weekly factory report is a shared Copilot automation that runs every Monday at 07:00 UTC.
It reads issues, pull requests and workflow runs and opens one report issue. It never labels, assigns or closes anything.

Options:
  --apply            Create the labels and save the shared automation in the workshop automation group.
                     Your own personal automation with the same name is replaced, so one schedule never starts two runs.
  --remove           Delete the workshop automation (shared, and your own personal one) and the group once it is empty (labels are kept)
  --labels-only      Create or update only the workshop labels
  --repo owner/name  Target repository (default: the current gh repository)
  --model id         Model for the automation. Default: auto, which is Copilot Fusion ("fusion" also saves as auto)
  --disabled         Save the automation disabled (default: enabled)
  --help             Show this help`;

export function parseArgs(argv) {
  const options = { action: 'dry-run', enabled: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) throw new Error(`${arg} needs a value`);
      i += 1;
      return next;
    };
    const setAction = (action) => {
      options.action = options.action === 'dry-run' || options.action === action ? action : 'conflict';
    };
    switch (arg) {
      case '--apply':
        setAction('apply');
        break;
      case '--remove':
        setAction('remove');
        break;
      case '--labels-only':
        setAction('labels');
        break;
      case '--repo':
        options.repo = value();
        break;
      case '--model':
        options.model = value();
        break;
      case '--disabled':
        options.enabled = false;
        break;
      case '--help':
      case '-h':
        return { action: 'help' };
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (options.action === 'conflict') throw new Error('Use only one of --apply, --remove, or --labels-only');
  if (options.repo && !/^[\w.-]+\/[\w.-]+$/.test(options.repo)) throw new Error(`Invalid --repo: ${options.repo}`);
  return options;
}

// The API can change between releases: refuse to save automations whose triggers it no longer offers.
function checkTriggerSchema(gh, repo, payloads) {
  const triggers = gh.api('GET', `/agents/repos/${repo}/automations/available-triggers`);
  const required = payloads.flatMap((payload) => Object.keys(payload.triggers));
  const missing = required.filter((id) => !(Array.isArray(triggers) ? triggers : []).some((t) => t.id === id));
  if (missing.length > 0) {
    throw new Error(
      `The automation API no longer offers the ${missing.join(' and ')} trigger. ` +
        'The automations schema changed; update scripts/automations/definitions.mjs before applying.',
    );
  }
}

function groupLink(repo, groupId) {
  return `ghapp://automations?group_repository=${encodeURIComponent(repo)}&automation_tag=${encodeURIComponent(groupId)}`;
}

function automationLink(repo, id) {
  const [owner, name] = repo.split('/');
  return `ghapp://automations/${encodeURIComponent(id)}?mode=cloud&owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`;
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const readPrompt = deps.readPrompt ?? defaultReadPrompt;
  const options = parseArgs(argv);

  if (options.action === 'help') {
    log(USAGE);
    return { action: 'help' };
  }

  if (options.action === 'dry-run') {
    const payloads = buildPayloads({ ...options }, readPrompt);
    const problems = payloads.flatMap((payload) => validateDefinition(payload));
    log(`Dry run for ${options.repo ?? 'the current repository'}. Nothing is sent to GitHub.`);
    log(`\nLabels (${WORKSHOP_LABELS.length}):`);
    for (const label of WORKSHOP_LABELS) log(`  ${label.name}  #${label.color}  ${label.description}`);
    log(`\nGroup: ${GROUP_NAME} - ${GROUP_DESCRIPTION}`);
    log(`\nShared automation (${payloads.length}):`);
    for (const payload of payloads) log(JSON.stringify(payload, null, 2));
    if (problems.length > 0) log(`\nCatalog check found problems:\n  ${problems.join('\n  ')}`);
    else log('\nCatalog check: every trigger, field, and tool exists in scripts/automations/catalog.json.');
    log('\nRun again with --apply to create it.');
    return { action: 'dry-run', labels: WORKSHOP_LABELS, group: GROUP_NAME, payloads, problems };
  }

  const gh = createGh(deps.runner ?? defaultRunner);
  requireAuth(gh);
  const info = repoInfo(gh, options.repo);
  const repo = info.repo;

  const ensureLabels = () => {
    for (const label of WORKSHOP_LABELS) {
      gh.call(['label', 'create', label.name, '--repo', repo, '--color', label.color, '--description', label.description, '--force']);
    }
    log(`Ensured ${WORKSHOP_LABELS.length} labels in ${repo}.`);
  };

  if (options.action === 'labels') {
    ensureLabels();
    return { action: 'labels', repo, labels: WORKSHOP_LABELS.map((l) => l.name) };
  }

  let existing;
  try {
    existing = listAutomations(gh, repo);
  } catch (error) {
    if (error.status !== 404) throw error;
    throw new Error(
      `Copilot Automations are not available in ${repo} (HTTP 404). Nothing was created or deleted. ` +
        'Check that your Copilot plan includes Copilot cloud agent and that your organization allows it and automations' +
        (info.isPrivate ? '.' : '. GitHub documents automations for private and internal repositories: if this public repository has none, use a private copy.'),
    );
  }
  const deleteAutomation = (automation) => {
    gh.api('DELETE', `/agents/repos/${repo}/automations/${automation.id}`);
    log(`Deleted ${automation.type ?? 'unknown'} automation ${automation.name} (${automation.id})`);
    return automation.name;
  };

  if (options.action === 'remove') {
    const names = new Set([REPORT_NAME]);
    const removed = existing.filter((a) => names.has(a.name)).map(deleteAutomation);
    if (removed.length === 0) log(`No workshop automations found in ${repo}.`);
    const group = listGroups(gh, repo).find((tag) => tag.name === GROUP_NAME);
    let groupRemoved = false;
    if (group) {
      const others = existing.filter((a) => !names.has(a.name) && (a.tag_ids ?? []).includes(group.id));
      if (others.length > 0) {
        log(`Kept group ${group.name}: it still holds ${others.map((a) => a.name).join(', ')}.`);
      } else {
        gh.api('DELETE', `/agents/repos/${repo}/automation-tags/${group.id}?expected_tag_version=${encodeURIComponent(group.version)}`);
        groupRemoved = true;
        log(`Deleted group ${group.name} (${group.id})`);
      }
    }
    return { action: 'remove', repo, removed, groupRemoved };
  }

  const payloads = buildPayloads(options, readPrompt);
  const names = new Set(payloads.map((payload) => payload.name));
  checkTriggerSchema(gh, repo, payloads);
  ensureLabels();
  const group = ensureGroupNamed(gh, repo, GROUP_NAME, GROUP_DESCRIPTION, log);

  // A group cannot mix personal and shared automations: workshop-named personal ones leave now and are deleted below.
  const otherScope = existing.filter((a) => (a.tag_ids ?? []).includes(group.id) && a.type !== AUTOMATION_TYPE);
  const foreign = otherScope.filter((a) => !names.has(a.name));
  if (foreign.length > 0) {
    throw new Error(
      `Group ${group.name} holds automations that are not ${AUTOMATION_TYPE}: ${foreign.map((a) => a.name).join(', ')}. ` +
        'A group cannot mix personal and shared automations. Move them to another group first.',
    );
  }
  for (const automation of otherScope) {
    leaveGroup(gh, repo, automation.id, group.id);
    log(`Moved ${automation.type ?? 'unknown'} automation ${automation.name} out of ${group.name}; it is replaced below.`);
  }

  // 1. Save every shared automation disabled and put it in the group.
  const results = [];
  for (const payload of [...payloads].reverse()) {
    const current = existing.find((a) => a.name === payload.name && a.type === AUTOMATION_TYPE);
    let id = current?.id;
    if (current) {
      // The type is fixed at creation.
      const { type, ...update } = payload;
      gh.api('PATCH', `/agents/repos/${repo}/automations/${id}`, { ...update, enabled: false });
    } else {
      id = gh.api('POST', `/agents/repos/${repo}/automations`, { ...payload, enabled: false })?.id;
      if (!id) throw new Error(`Creating ${payload.name} returned no id.`);
    }
    joinGroup(gh, repo, id, group.id);
    results.unshift({ name: payload.name, id, action: current ? 'updated' : 'created' });
    log(`${current ? 'Updated' : 'Created'} shared automation ${payload.name}: ${id}`);
  }

  // 2. Read every automation back while it is still disabled, so a mismatch changes nothing that runs.
  const verifyAll = (expected) => {
    const problems = payloads.flatMap((payload, index) =>
      verifySaved(getAutomation(gh, repo, results[index].id), expected(payload), group.id).map(
        (problem) => `${payload.name}: ${problem}`,
      ),
    );
    if (problems.length > 0) {
      throw new Error(`Saved automations do not match the payloads; check the automations API.\n  ${problems.join('\n  ')}`);
    }
  };
  verifyAll((payload) => ({ ...payload, enabled: false }));

  // 3. Replace your own personal automation with the same name (the API hides other people's), so one schedule never starts two runs.
  const replaced = existing.filter((a) => names.has(a.name) && a.type !== AUTOMATION_TYPE).map(deleteAutomation);

  // 4. Enable, then confirm the final state.
  payloads.forEach((payload, index) => {
    if (payload.enabled) gh.api('PATCH', `/agents/repos/${repo}/automations/${results[index].id}`, { enabled: true });
  });
  verifyAll((payload) => payload);

  log('');
  for (const result of results) log(`${result.name}  ${automationLink(repo, result.id)}`);
  log(`Group ${group.name} (${group.id})  ${groupLink(repo, group.id)}`);
  log(
    `\nThe shared automation is ${options.enabled ? 'enabled' : 'disabled'}. ` +
      "It runs as Copilot and uses the repository owner's AI credits.",
  );
  log('Try it now: open it in the Automations view and run it once.');
  return { action: 'apply', repo, group: { id: group.id, name: group.name }, results, replaced };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`automations: ${error.message}`);
    console.error('Run with --help for usage.');
    process.exitCode = 1;
  }
}
