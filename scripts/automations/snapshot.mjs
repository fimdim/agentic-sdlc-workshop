#!/usr/bin/env node
// Exports every Copilot Automation in a repository to files, and recreates the automations from those files.
// export only reads from GitHub and writes the snapshot folder; import is a dry run unless --apply.

import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  API_VERSION,
  GROUP_NAME,
  FUSION_MODEL,
  REPORT_NAME,
  buildReportPayload,
} from './definitions.mjs';
import { validateDefinition } from './catalog.mjs';
import {
  createGh,
  defaultRunner,
  ensureGroupNamed,
  getAutomation,
  joinGroup,
  listAutomations,
  listGroups,
  resolveRepo,
  sameSet,
} from './github.mjs';

export const DEFAULT_DIR = join(dirname(fileURLToPath(import.meta.url)), 'snapshot');
export const SNAPSHOT_FORMAT = 1;
const MANIFEST = 'manifest.json';
// Set by GitHub: dropped on export and never sent on import.
export const READ_ONLY_FIELDS = ['id', 'state', 'created_at', 'created_by', 'updated_at', 'tag_ids', 'tag_membership_version'];
const KEY_ORDER = ['name', 'type', 'enabled', 'model', 'require_actor_write_permission', 'group', 'tools', 'triggers'];

const USAGE = `Usage:
  npm run automations:export [-- options]   Save every automation in the repository to the snapshot folder
  npm run automations:import [-- options]   Create or update the automations from the snapshot folder

export only reads from GitHub. It writes manifest.json plus one <name>.json and <name>.prompt.md per automation,
then reports how the workshop automations differ from definitions.mjs, prompts/, and .github/agents/.

import is a dry run unless --apply. It matches automations by name and type and never deletes one.
Lab solutions use the same format, for example: npm run automations:import -- --dir solutions/operate/automations

Options:
  --repo owner/name  Repository to export from or import into (default: the current gh repository)
  --dir path         Snapshot folder (default: scripts/automations/snapshot)
  --apply            import: create the labels, groups, and automations, then enable the ones the snapshot enables
  --disabled         import: leave every automation disabled
  --help             Show this help`;

export function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') return { command: 'help' };
  if (command !== 'export' && command !== 'import') throw new Error(`Unknown command: ${command}. Use export or import.`);
  const options = { command, dir: DEFAULT_DIR, apply: false, enabled: true };
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    const value = () => {
      const next = rest[i + 1];
      if (!next || next.startsWith('--')) throw new Error(`${arg} needs a value`);
      i += 1;
      return next;
    };
    const importOnly = () => {
      if (command !== 'import') throw new Error(`${arg} works only with import`);
    };
    switch (arg) {
      case '--repo':
        options.repo = value();
        break;
      case '--dir':
        options.dir = resolve(value());
        break;
      case '--apply':
        importOnly();
        options.apply = true;
        break;
      case '--disabled':
        importOnly();
        options.enabled = false;
        break;
      case '--help':
      case '-h':
        return { command: 'help' };
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (options.repo && !/^[\w.-]+\/[\w.-]+$/.test(options.repo)) throw new Error(`Invalid --repo: ${options.repo}`);
  return options;
}

const normalize = (text) => text.replace(/\r\n/g, '\n');
const toJson = (value) => `${JSON.stringify(value, null, 2)}\n`;
const compareText = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0);
const byName = (a, b) => compareText(a.name, b.name);
const isSnapshotFile = (file) => typeof file === 'string' && /^[a-z0-9][a-z0-9.-]*$/.test(file) && file !== MANIFEST;
const displayDir = (dir) => relative(process.cwd(), dir) || '.';

function sortKeys(value, order = []) {
  if (Array.isArray(value)) return value.map((item) => sortKeys(item));
  if (!value || typeof value !== 'object') return value;
  const rank = (key) => (order.includes(key) ? order.indexOf(key) : order.length);
  const keys = Object.keys(value).sort((a, b) => rank(a) - rank(b) || compareText(a, b));
  return Object.fromEntries(keys.map((key) => [key, sortKeys(value[key])]));
}

export function slugify(name) {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'automation';
}

function uniqueSlug(automation, taken) {
  const base = slugify(automation.name);
  let slug = base === 'manifest' || taken.has(base) ? `${base}-${automation.type}` : base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${automation.type}-${n}`;
  taken.add(slug);
  return slug;
}

// Keeps every field GitHub may need to recreate the automation, including ones this script does not know yet.
export function portableAutomation(saved, groupNames = new Map()) {
  const portable = Object.fromEntries(Object.entries(saved).filter(([key]) => !READ_ONLY_FIELDS.includes(key)));
  const group = (saved.tag_ids ?? []).map((id) => groupNames.get(id)).find(Boolean);
  if (group) portable.group = group;
  return portable;
}

// Trigger labels, plus every label that shares a trigger label's "prefix:", such as auto:blocked.
export function referencedLabels(automations, repoLabels, log = () => {}) {
  const names = new Set(automations.flatMap((a) => Object.values(a.triggers ?? {}).flatMap((t) => t?.labels ?? [])));
  const prefixes = [...new Set([...names].filter((n) => n.includes(':')).map((n) => `${n.split(':')[0]}:`))];
  for (const name of names) {
    if (!repoLabels.some((label) => label.name === name)) log(`Warning: trigger label ${name} does not exist in the repository.`);
  }
  return repoLabels
    .filter((label) => names.has(label.name) || prefixes.some((prefix) => label.name.startsWith(prefix)))
    .map(({ name, color, description }) => ({ name, color, description: description ?? '' }))
    .sort(byName);
}

function tryListGroups(gh, repo) {
  try {
    return listGroups(gh, repo);
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

function readManifest(dir) {
  const path = join(dir, MANIFEST);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error(`${displayDir(path)} is not valid JSON. Fix or delete it, then export again.`);
  }
}

// Turns portable automations into the snapshot files: one definition and one prompt per automation, plus the manifest.
export function buildSnapshotFiles(automations, { groups = [], labels = [] } = {}) {
  const usedGroups = new Set(automations.map((a) => a.group).filter(Boolean));
  const manifestGroups = groups
    .filter((group) => usedGroups.has(group.name))
    .map(({ name, description }) => ({ name, description: description ?? '' }))
    .sort(byName);
  const files = {};
  const entries = [];
  const taken = new Set();
  for (const automation of automations) {
    const slug = uniqueSlug(automation, taken);
    const { prompt, ...definition } = automation;
    const entry = { name: automation.name, type: automation.type, file: `${slug}.json`, prompt_file: `${slug}.prompt.md` };
    files[entry.file] = toJson(sortKeys(definition, KEY_ORDER));
    files[entry.prompt_file] = prompt;
    entries.push(entry);
  }
  const manifest = {
    format: SNAPSHOT_FORMAT,
    api_version: API_VERSION,
    groups: manifestGroups,
    labels,
    automations: entries,
  };
  return { manifest, files, entries };
}

// Removes files that only the previous export wrote, so automations deleted in GitHub leave no stale files.
export function writeSnapshot(dir, manifest, files) {
  const previous = readManifest(dir);
  if (previous && previous.format !== SNAPSHOT_FORMAT) {
    throw new Error(`${displayDir(join(dir, MANIFEST))} is not an automation snapshot. Choose another --dir; nothing was written.`);
  }
  mkdirSync(dir, { recursive: true });
  for (const entry of previous?.automations ?? []) {
    for (const file of [entry?.file, entry?.prompt_file]) {
      if (isSnapshotFile(file) && !(file in files)) rmSync(join(dir, file), { force: true });
    }
  }
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
  writeFileSync(join(dir, MANIFEST), toJson(manifest));
}

function exportSnapshot(options, deps) {
  const { log } = deps;
  const gh = createGh(deps.runner ?? defaultRunner);
  gh.call(['auth', 'status', '--active']);
  const repo = resolveRepo(gh, options);

  // Some repositories' automation APIs have no groups and answer 404 to every group route.
  const groups = tryListGroups(gh, repo);
  const tags = groups !== null;
  const groupNames = new Map((groups ?? []).map((group) => [group.id, group.name]));
  const automations = listAutomations(gh, repo, { tags })
    .map((item) => {
      const saved = getAutomation(gh, repo, item.id, { tags });
      if (typeof saved?.name !== 'string' || typeof saved.prompt !== 'string') {
        throw new Error(`GitHub returned no name or prompt for automation ${item.id}. Nothing was written.`);
      }
      return portableAutomation({ ...saved, prompt: normalize(saved.prompt) }, groupNames);
    })
    .sort((a, b) => compareText(a.name, b.name) || compareText(a.type, b.type));

  const repoLabels = JSON.parse(
    gh.call(['label', 'list', '--repo', repo, '--json', 'name,color,description', '--limit', '1000']),
  );
  const labels = referencedLabels(automations, repoLabels, log);
  const { manifest, files, entries } = buildSnapshotFiles(automations, { groups: groups ?? [], labels });
  const manifestGroups = manifest.groups;
  writeSnapshot(options.dir, manifest, files);

  log(`Exported ${entries.length} automations from ${repo} to ${displayDir(options.dir)}:`);
  for (const entry of entries) log(`  ${entry.name} (${entry.type})  ${entry.file}, ${entry.prompt_file}`);
  log(`Labels: ${labels.map((label) => label.name).join(', ') || 'none'}`);
  if (!tags) log("Groups: none. This repository's automation API does not offer groups.");
  else log(`Groups: ${manifestGroups.map((group) => group.name).join(', ') || 'none'}`);
  log('Prompts are stored exactly as GitHub returned them. Review the files before you commit them.');

  const drift = driftReport(automations, { groupsSupported: tags, readPrompt: deps.readPrompt });
  printDrift(drift, log);
  return { command: 'export', repo, dir: options.dir, manifest, drift };
}

function firstDifferentLine(actual, expected) {
  if (actual === expected) return 0;
  const a = actual.split('\n');
  const b = expected.split('\n');
  let line = 0;
  while (line < a.length && line < b.length && a[line] === b[line]) line += 1;
  return line + 1;
}

function compareWithDefinition(live, expected, expectedGroup) {
  const differences = [];
  if (live.type !== expected.type) differences.push(`type is ${live.type}, definitions.mjs uses ${expected.type}`);
  if (live.require_actor_write_permission !== expected.require_actor_write_permission) {
    differences.push(`require_actor_write_permission is ${live.require_actor_write_permission}, definitions.mjs uses ${expected.require_actor_write_permission}`);
  }
  if (!sameSet(live.tools, expected.tools)) {
    const missing = expected.tools.filter((tool) => !(live.tools ?? []).includes(tool));
    const extra = (live.tools ?? []).filter((tool) => !expected.tools.includes(tool));
    differences.push(
      `tools differ${missing.length ? `; missing ${missing.join(', ')}` : ''}${extra.length ? `; extra ${extra.join(', ')}` : ''}`,
    );
  }
  for (const [type, trigger] of Object.entries(expected.triggers)) {
    const actual = live.triggers?.[type];
    if (!actual) {
      differences.push(`trigger ${type} is missing`);
      continue;
    }
    if (trigger.labels && !sameSet(actual.labels, trigger.labels)) {
      differences.push(`${type} labels are ${(actual.labels ?? []).join(', ') || 'none'}, definitions.mjs uses ${trigger.labels.join(', ')}`);
    }
    if (trigger.write_scope && actual.write_scope !== trigger.write_scope) {
      differences.push(`${type} write_scope is ${actual.write_scope}, definitions.mjs uses ${trigger.write_scope}`);
    }
    if (trigger.cadence && !sameSet(actual.cadence, trigger.cadence)) {
      differences.push(`${type} cadence is ${(actual.cadence ?? []).join(', ') || 'none'}, definitions.mjs uses ${trigger.cadence.join(', ')}`);
    }
    for (const field of ['day_of_week', 'hour_utc', 'minute_utc']) {
      if (trigger[field] !== undefined && actual[field] !== trigger[field]) {
        differences.push(`${type} ${field} is ${actual[field] ?? 'missing'}, definitions.mjs uses ${trigger[field]}`);
      }
    }
    if (Boolean(actual.allow_copilot_triggers) !== Boolean(trigger.allow_copilot_triggers)) {
      differences.push(`${type} allow_copilot_triggers is ${Boolean(actual.allow_copilot_triggers)}, definitions.mjs uses ${Boolean(trigger.allow_copilot_triggers)}`);
    }
  }
  const extra = Object.keys(live.triggers ?? {}).filter((type) => !(type in expected.triggers));
  if (extra.length > 0) differences.push(`extra triggers ${extra.join(', ')}`);
  if (live.model !== expected.model) {
    const describe = (model) => (model === FUSION_MODEL ? `model ${model} (Copilot Fusion)` : model ? `model ${model}` : 'no model');
    differences.push(`uses ${describe(live.model)}, definitions.mjs uses ${describe(expected.model)}`);
  }
  const line = firstDifferentLine(normalize(live.prompt ?? ''), normalize(expected.prompt));
  if (line > 0) differences.push(`prompt differs from line ${line}`);
  if (expectedGroup && live.group !== expectedGroup) {
    differences.push(`group is ${live.group ?? 'none'}, definitions.mjs uses ${expectedGroup}`);
  }
  return differences;
}

// Compares the live workshop automation (the weekly report) with what `npm run automations -- --apply` would save.
// Never changes files.
export function driftReport(automations, { groupsSupported = false, readPrompt } = {}) {
  const expectedGroup = groupsSupported ? GROUP_NAME : undefined;
  const managed = new Set();
  const items = [];
  for (const name of [REPORT_NAME]) {
    const matches = automations.filter((a) => a.name === name);
    managed.add(name);
    if (matches.length === 0) {
      items.push({ name, status: 'missing', differences: [], info: [] });
      continue;
    }
    const live = matches.find((a) => a.type === 'shared') ?? matches[0];
    const expected = buildReportPayload({}, readPrompt);
    const differences = compareWithDefinition(live, expected, expectedGroup);
    if (matches.length > 1) differences.push(`${matches.length} automations share this name`);
    const info = [];
    if (live.enabled === false) info.push('disabled');
    items.push({ name, status: differences.length > 0 ? 'drift' : 'in-sync', differences, info });
  }
  const unmanaged = automations.filter((a) => !managed.has(a.name)).map((a) => `${a.name} (${a.type})`);
  return { items, unmanaged };
}

function printDrift(drift, log) {
  log('');
  const present = drift.items.filter((item) => item.status !== 'missing');
  if (present.length === 0) log('No workshop automations to compare with definitions.mjs.');
  else log('Drift against definitions.mjs and prompts/, the source of truth for the workshop automations:');
  for (const item of drift.items) {
    const status = { 'in-sync': 'in sync', drift: 'differs', missing: 'not created in GitHub' }[item.status];
    log(`  ${item.name}: ${status}${item.info.length > 0 ? ` [${item.info.join(', ')}]` : ''}`);
    for (const difference of item.differences) log(`    - ${difference}`);
  }
  if (drift.unmanaged.length > 0) log(`Not managed by definitions.mjs: ${drift.unmanaged.join(', ')}`);
  if (present.some((item) => item.status === 'drift')) {
    log('To make GitHub match the repository, run npm run automations -- --apply with --repo set to the exported repository, then export again.');
  }
}

export function loadSnapshot(dir) {
  const manifest = readManifest(dir);
  if (!manifest) throw new Error(`No ${MANIFEST} in ${displayDir(dir)}. Run npm run automations:export first.`);
  if (manifest.format !== SNAPSHOT_FORMAT) {
    throw new Error(`Unsupported snapshot format ${manifest.format}; this script reads format ${SNAPSHOT_FORMAT}.`);
  }
  const groups = manifest.groups ?? [];
  const labels = manifest.labels ?? [];
  if (!Array.isArray(manifest.automations) || !Array.isArray(groups) || !Array.isArray(labels)) {
    throw new Error(`${MANIFEST} needs automations, groups, and labels arrays.`);
  }
  for (const label of labels) {
    if (typeof label?.name !== 'string' || !/^[0-9a-f]{6}$/i.test(label.color ?? '')) {
      throw new Error(`Invalid label in ${MANIFEST}: ${JSON.stringify(label)}`);
    }
  }
  const automations = manifest.automations.map((entry) => {
    for (const file of [entry?.file, entry?.prompt_file]) {
      if (!isSnapshotFile(file)) throw new Error(`Invalid file name in ${MANIFEST}: ${JSON.stringify(file)}`);
      if (!existsSync(join(dir, file))) throw new Error(`${file} is missing for ${entry.name}.`);
    }
    const definition = JSON.parse(readFileSync(join(dir, entry.file), 'utf8'));
    const prompt = normalize(readFileSync(join(dir, entry.prompt_file), 'utf8'));
    if (definition.name !== entry.name || definition.type !== entry.type) {
      throw new Error(`${entry.file} does not match its ${MANIFEST} entry ${entry.name} (${entry.type}).`);
    }
    if (!prompt.trim()) throw new Error(`${entry.prompt_file} is empty.`);
    if (definition.group && !groups.some((group) => group.name === definition.group)) {
      throw new Error(`${entry.file} names the group ${definition.group}, which ${MANIFEST} does not list.`);
    }
    return { ...definition, prompt };
  });
  const keys = automations.map((a) => `${a.type}\n${a.name}`);
  const duplicate = keys.find((key, index) => keys.indexOf(key) !== index);
  if (duplicate) throw new Error(`The snapshot holds two ${duplicate.split('\n')[0]} automations named ${duplicate.split('\n')[1]}.`);
  return { manifest: { ...manifest, groups, labels }, automations };
}

// GitHub leaves allow_copilot_triggers out when it is false, so import sends false explicitly: an update must
// not keep a target automation's true value, which would let labels added by Copilot start it.
export function toPayload(automation) {
  const payload = Object.fromEntries(
    Object.entries(automation).filter(([key]) => key !== 'group' && !READ_ONLY_FIELDS.includes(key)),
  );
  if (payload.triggers && typeof payload.triggers === 'object') {
    payload.triggers = Object.fromEntries(
      Object.entries(payload.triggers).map(([type, trigger]) => [
        type,
        Array.isArray(trigger?.labels) ? { ...trigger, allow_copilot_triggers: trigger.allow_copilot_triggers ?? false } : trigger,
      ]),
    );
  }
  return payload;
}

// GitHub may add defaults, so only the fields the snapshot sets are compared. Lists of values compare as sets.
function matches(actual, expected) {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false;
    if (expected.every((value) => value === null || typeof value !== 'object')) {
      return sameSet(actual.map((v) => JSON.stringify(v)), expected.map((v) => JSON.stringify(v)));
    }
    return expected.every((value, index) => matches(actual[index], value));
  }
  if (expected && typeof expected === 'object') {
    return Boolean(actual) && typeof actual === 'object' && Object.entries(expected).every(([key, value]) => matches(actual[key], value));
  }
  if (expected === false && actual === undefined) return true;
  return actual === expected;
}

export function verifySaved(saved, payload, groupId) {
  const problems = Object.entries(payload)
    .filter(([key, value]) => !matches(saved?.[key], value))
    .map(([key]) => `${key} differs`);
  const extra = Object.keys(saved?.triggers ?? {}).filter((type) => !(type in (payload.triggers ?? {})));
  if (extra.length > 0) problems.push(`unexpected triggers ${extra.join(', ')}`);
  for (const [type, trigger] of Object.entries(payload.triggers ?? {})) {
    if (trigger.allow_copilot_triggers === undefined && saved?.triggers?.[type]?.allow_copilot_triggers === true) {
      problems.push(`${type} unexpectedly allows Copilot triggers`);
    }
  }
  if (groupId && !(saved?.tag_ids ?? []).includes(groupId)) problems.push('not in its group');
  return problems;
}

function describeTriggers(triggers = {}) {
  const parts = Object.entries(triggers).map(([type, trigger]) => {
    const details = [];
    if (trigger?.labels) details.push(trigger.labels.join(', '));
    if (trigger?.cadence) details.push(trigger.cadence.join(', '));
    if (typeof trigger?.hour_utc === 'number') {
      details.push(`${String(trigger.hour_utc).padStart(2, '0')}:${String(trigger.minute_utc ?? 0).padStart(2, '0')} UTC`);
    }
    return details.length > 0 ? `${type} (${details.join(' ')})` : type;
  });
  return parts.join('; ') || 'no triggers';
}

function importSnapshot(options, deps) {
  const { log } = deps;
  const { manifest, automations } = loadSnapshot(options.dir);
  const items = automations.map((automation) => ({
    group: automation.group,
    payload: { ...toPayload(automation), enabled: options.enabled && automation.enabled !== false },
  }));

  const catalogProblems = automations.flatMap((automation) => validateDefinition(automation));

  if (!options.apply) {
    log(`Dry run for ${options.repo ?? 'the current repository'} from ${displayDir(options.dir)}. Nothing is sent to GitHub.`);
    log(`\nLabels (${manifest.labels.length}):`);
    for (const label of manifest.labels) log(`  ${label.name}  #${label.color}  ${label.description ?? ''}`);
    if (manifest.groups.length > 0) {
      log(`\nGroups (${manifest.groups.length}):`);
      for (const group of manifest.groups) log(`  ${group.name} - ${group.description ?? ''}`);
    }
    log(`\nAutomations (${items.length}), matched by name and type, created when missing and updated otherwise:`);
    for (const { group, payload } of items) {
      const state = payload.enabled ? 'enabled' : 'disabled';
      log(`  ${payload.name} (${payload.type}, ${state}${group ? `, group ${group}` : ''}): ${describeTriggers(payload.triggers)}`);
    }
    if (catalogProblems.length > 0) log(`\nCatalog check found problems:\n  ${catalogProblems.join('\n  ')}`);
    else log('\nCatalog check: every trigger, field, and tool exists in scripts/automations/catalog.json.');
    log('\nRun again with --apply to create or update them. Nothing is deleted.');
    return {
      command: 'import',
      mode: 'dry-run',
      manifest,
      payloads: items.map((item) => item.payload),
      problems: catalogProblems,
    };
  }
  if (catalogProblems.length > 0) {
    log(`Warning: the catalog check found problems; GitHub may reject these automations:\n  ${catalogProblems.join('\n  ')}`);
  }

  const gh = createGh(deps.runner ?? defaultRunner);
  gh.call(['auth', 'status', '--active']);
  const repo = resolveRepo(gh, options);
  const wantsGroups = items.some((item) => item.group);
  const targetGroups = wantsGroups ? tryListGroups(gh, repo) : [];
  const useGroups = wantsGroups && targetGroups !== null;
  if (wantsGroups && !useGroups) {
    log(`Warning: the automations API of ${repo} offers no groups, so the automations are imported without them.`);
    for (const item of items) item.group = undefined;
  }
  const existing = listAutomations(gh, repo, { tags: useGroups });

  const conflicts = [];
  for (const { payload } of items) {
    const sameName = existing.filter((a) => a.name === payload.name);
    const sameType = sameName.filter((a) => a.type === payload.type);
    if (sameType.length > 1) conflicts.push(`${sameType.length} ${payload.type} automations are named ${payload.name}`);
    const other = sameName.find(
      (a) => a.type !== payload.type && !items.some((item) => item.payload.name === a.name && item.payload.type === a.type),
    );
    if (other) conflicts.push(`a ${other.type} automation named ${payload.name} already exists, so both would run`);
  }
  // A group cannot mix personal and shared automations, so check before anything is saved.
  for (const group of useGroups ? manifest.groups : []) {
    const types = new Set(items.filter((item) => item.group === group.name).map((item) => item.payload.type));
    if (types.size > 1) conflicts.push(`the snapshot puts personal and shared automations in the group ${group.name}`);
    const target = targetGroups.find((g) => g.name === group.name);
    if (!target || types.size === 0) continue;
    for (const other of existing) {
      if ((other.tag_ids ?? []).includes(target.id) && !types.has(other.type)) {
        conflicts.push(`the group ${group.name} holds the ${other.type} automation ${other.name}, and a group cannot mix personal and shared automations`);
      }
    }
  }
  if (conflicts.length > 0) {
    throw new Error(`Nothing was imported into ${repo}. Rename, move, or delete these first:\n  ${conflicts.join('\n  ')}`);
  }

  for (const label of manifest.labels) {
    gh.call(['label', 'create', label.name, '--repo', repo, '--color', label.color, '--description', label.description ?? '', '--force']);
  }
  log(`Ensured ${manifest.labels.length} labels in ${repo}.`);
  const groupIds = new Map();
  for (const group of manifest.groups.filter((g) => items.some((item) => item.group === g.name))) {
    groupIds.set(group.name, ensureGroupNamed(gh, repo, group.name, group.description ?? '', log).id);
  }

  // 1. Save every automation disabled, last first, so nothing half-imported runs.
  const results = [];
  for (const { group, payload } of [...items].reverse()) {
    const current = existing.find((a) => a.name === payload.name && a.type === payload.type);
    let id = current?.id;
    if (current) {
      // The type is fixed at creation.
      const { type, ...update } = payload;
      gh.api('PATCH', `/agents/repos/${repo}/automations/${id}`, { ...update, enabled: false });
    } else {
      id = gh.api('POST', `/agents/repos/${repo}/automations`, { ...payload, enabled: false })?.id;
      if (!id) throw new Error(`Creating ${payload.name} returned no id.`);
    }
    if (group) joinGroup(gh, repo, id, groupIds.get(group));
    results.unshift({ name: payload.name, type: payload.type, id, action: current ? 'updated' : 'created' });
    log(`${current ? 'Updated' : 'Created'} ${payload.type} automation ${payload.name} (disabled): ${id}`);
  }

  // 2. Read every automation back. The API ignores fields it does not know.
  const verifyAll = (enabled, consequence) => {
    const saved = results.map((result) => getAutomation(gh, repo, result.id, { tags: useGroups }));
    const problems = items.flatMap(({ group, payload }, index) =>
      verifySaved(saved[index], { ...payload, enabled: enabled(payload) }, groupIds.get(group)).map(
        (problem) => `${payload.name}: ${problem}`,
      ),
    );
    if (problems.length > 0) {
      throw new Error(`Saved automations do not match the snapshot; ${consequence}\n  ${problems.join('\n  ')}`);
    }
    return saved;
  };
  verifyAll(() => false, 'every imported automation is still disabled.');

  // 3. Enable, last first, and confirm the final state.
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (items[index].payload.enabled) gh.api('PATCH', `/agents/repos/${repo}/automations/${results[index].id}`, { enabled: true });
  }
  const final = verifyAll((payload) => payload.enabled, 'check them in the Automations view.');

  const enabledCount = items.filter((item) => item.payload.enabled).length;
  log(`\nImported ${results.length} automations into ${repo}; ${enabledCount} enabled.`);
  items.forEach(({ payload }, index) => {
    if (results[index].action === 'updated' && payload.model === undefined && final[index]?.model) {
      log(`Note: ${payload.name} keeps the model ${final[index].model} it had in ${repo}; the snapshot sets no model.`);
    }
  });
  if (items.some((item) => item.payload.type === 'shared')) {
    log("Shared automations run as Copilot and use the repository owner's AI credits.");
  }
  return { command: 'import', mode: 'apply', repo, results };
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const options = parseArgs(argv);
  if (options.command === 'help') {
    log(USAGE);
    return { command: 'help' };
  }
  return options.command === 'export' ? exportSnapshot(options, { ...deps, log }) : importSnapshot(options, { ...deps, log });
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`automations snapshot: ${error.message}`);
    console.error('Run with --help for usage.');
    process.exitCode = 1;
  }
}
