#!/usr/bin/env node
// Copies a lab's finished files from solutions/<lab>/files/ into the repository, so anyone can catch up.
// Dry run by default; --apply copies. Labs listed under "requires" in solutions/manifest.json are copied first.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOLUTIONS = 'solutions';

const USAGE = `Usage:
  npm run solution                       List the labs
  npm run solution -- <lab> [options]    Show the files a lab's solution adds or changes

Options:
  --apply      Copy the files into the repository (overwrites changed files)
  --no-deps    Skip the labs this lab requires
  --help       Show this help`;

export function parseArgs(argv) {
  const options = { apply: false, deps: true };
  for (const arg of argv) {
    if (arg === '--apply') options.apply = true;
    else if (arg === '--no-deps') options.deps = false;
    else if (arg === '--help' || arg === '-h') return { help: true };
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else if (options.lab) throw new Error(`Only one lab at a time: ${options.lab}, ${arg}`);
    else options.lab = arg;
  }
  return options;
}

export function loadManifest(root = ROOT) {
  const manifest = JSON.parse(readFileSync(join(root, SOLUTIONS, 'manifest.json'), 'utf8'));
  const ids = new Set(manifest.labs.map((lab) => lab.id));
  for (const lab of manifest.labs) {
    for (const dep of lab.requires ?? []) {
      if (!ids.has(dep)) throw new Error(`Lab ${lab.id} requires unknown lab ${dep}`);
    }
  }
  return manifest;
}

// Dependencies first, each lab once. Throws on a cycle.
export function resolveOrder(manifest, id, withDeps = true) {
  const byId = new Map(manifest.labs.map((lab) => [lab.id, lab]));
  if (!byId.has(id)) throw new Error(`Unknown lab: ${id}. Run npm run solution to list the labs.`);
  if (!withDeps) return [byId.get(id)];
  const order = [];
  const visiting = new Set();
  const visit = (labId) => {
    if (order.some((lab) => lab.id === labId)) return;
    if (visiting.has(labId)) throw new Error(`Cycle in solutions/manifest.json at ${labId}`);
    visiting.add(labId);
    for (const dep of byId.get(labId).requires ?? []) visit(dep);
    visiting.delete(labId);
    order.push(byId.get(labId));
  };
  visit(id);
  return order;
}

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

const sameContent = (a, b) => existsSync(b) && statSync(a).size === statSync(b).size && readFileSync(a).equals(readFileSync(b));

// Later labs win when two labs ship the same file, for example the instructions in module-0 and flow-common.
export function planCopy(root, labs) {
  const plan = new Map();
  for (const lab of labs) {
    const filesDir = join(root, SOLUTIONS, lab.id, 'files');
    for (const source of listFiles(filesDir)) {
      const target = relative(filesDir, source).split(sep).join('/');
      plan.set(target, { lab: lab.id, source, target });
    }
  }
  return [...plan.values()].map((item) => {
    const destination = join(root, item.target);
    const status = !existsSync(destination) ? 'new' : sameContent(item.source, destination) ? 'same' : 'changed';
    return { ...item, status };
  });
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const root = deps.root ?? ROOT;
  const options = parseArgs(argv);
  if (options.help) {
    log(USAGE);
    return { help: true };
  }
  const manifest = loadManifest(root);
  if (!options.lab) {
    log('Labs with solutions:\n');
    for (const lab of manifest.labs) {
      const needs = lab.requires?.length ? `  (requires ${lab.requires.join(', ')})` : '';
      log(`  ${lab.id.padEnd(12)} ${lab.title}${needs}`);
    }
    log('\nShow what a lab adds: npm run solution -- <lab>. Copy it: npm run solution -- <lab> --apply');
    return { labs: manifest.labs };
  }

  const labs = resolveOrder(manifest, options.lab, options.deps);
  const plan = planCopy(root, labs);
  const pending = plan.filter((item) => item.status !== 'same');
  log(`${options.apply ? 'Copying' : 'Dry run for'} ${labs.map((lab) => lab.id).join(' -> ')}:\n`);
  for (const item of plan) log(`  ${item.status.padEnd(8)} ${item.target}  (${item.lab})`);
  if (plan.length === 0) log('  This lab has no files to copy.');

  if (options.apply) {
    for (const item of pending) {
      const destination = join(root, item.target);
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(item.source, destination);
    }
    log(`\nCopied ${pending.length} files; ${plan.length - pending.length} were already up to date.`);
  } else if (pending.length > 0) {
    log(`\n${pending.length} files would be added or changed. Run again with --apply to copy them.`);
  }

  for (const lab of labs) {
    if (lab.automations) {
      log(`\n${lab.id}: preview its automations with npm run automations:import -- --dir solutions/${lab.id}/automations`);
      log(`${' '.repeat(lab.id.length)}  then create them with the same command plus --apply.`);
    }
    if (lab.hint) log(`\n${lab.id}: ${lab.hint}`);
  }
  if (options.apply && plan.some((item) => item.target.startsWith('.github/workflows/') && item.target.endsWith('.md'))) {
    log('\nAgentic workflows were copied with reference .lock.yml files. Run gh aw compile now: the compiled schedule');
    log('depends on your repository, and the A5 lock-file check fails until the lock files match. Commit the .md and .lock.yml files together.');
  }
  return { labs: labs.map((lab) => lab.id), plan, copied: options.apply ? pending.length : 0 };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`solution: ${error.message}`);
    process.exitCode = 1;
  }
}
