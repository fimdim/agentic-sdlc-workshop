#!/usr/bin/env node
// Maintainer tool for the agentic workflow solutions. Each lab is compiled with gh aw in its own temporary Git repository
// (the lab plus the labs it requires), and the generated files are copied back into solutions/<lab>/files/.
// --check compares instead of copying, and fails when a committed lock file is stale.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadManifest, resolveOrder } from './solution.mjs';

const ACTION_PINS = '.github/aw/actions-lock.json';
const SHARED_GENERATED = [ACTION_PINS, '.github/workflows/agentics-maintenance.yml'];
// Every lab runs in a repository that already has the Module 0 files, and gh aw compile records
// the custom agents it finds there, so each lab is compiled with them.
const BASE_LAB = 'module-0';

const USAGE = `Usage:
  npm run solutions:compile                 Recompile every agentic workflow lab and update its generated files
  npm run solutions:compile -- --check      Fail when a lab's generated files are missing or stale
  npm run solutions:compile -- assign [--check] Only one lab

Requires the gh-aw extension, latest stable release: gh extension install github/gh-aw (or gh extension upgrade gh-aw)`;

export function compilerVersions(root) {
  const versions = new Set();
  for (const lab of readdirSync(join(root, 'solutions'), { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
    for (const file of listFiles(join(root, 'solutions', lab.name, 'files', '.github', 'workflows'))) {
      if (!file.endsWith('.lock.yml')) continue;
      const match = readFileSync(file, 'utf8').match(/^# gh-aw-metadata: .*"compiler_version":"([^"]+)"/m);
      versions.add(match ? match[1] : 'unknown');
    }
  }
  return [...versions].sort();
}

export function isGenerated(path) {
  return path.endsWith('.lock.yml') || SHARED_GENERATED.includes(path);
}

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

const toPosix = (path) => path.split(sep).join('/');

export function workflowSources(root, labId) {
  const filesDir = join(root, 'solutions', labId, 'files');
  return listFiles(join(filesDir, '.github', 'workflows'))
    .map((path) => toPosix(relative(filesDir, path)))
    .filter((path) => /^\.github\/workflows\/[^/]+\.md$/.test(path));
}

function exec(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  if (result.error) throw new Error(`${command} ${args.join(' ')}: ${result.error.message}`);
  return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() };
}

export function compileLab(root, manifest, labId, { check = false, log = console.log } = {}) {
  const sources = workflowSources(root, labId);
  if (sources.length === 0) return { lab: labId, skipped: true, problems: [] };

  const work = mkdtempSync(join(tmpdir(), `aw-${labId}-`));
  try {
    copyFileSync(join(root, '.gitattributes'), join(work, '.gitattributes'));
    const init = exec('git', ['init', '-q', '-b', 'main'], work);
    if (init.status !== 0) throw new Error(`git init failed: ${init.output}`);
    const labs = [...resolveOrder(manifest, BASE_LAB), ...resolveOrder(manifest, labId)];
    for (const lab of labs.filter((lab, index) => labs.findIndex((other) => other.id === lab.id) === index)) {
      const filesDir = join(root, 'solutions', lab.id, 'files');
      for (const source of listFiles(filesDir)) {
        const target = toPosix(relative(filesDir, source));
        // Check with the same action pins as a participant or aw-lint. Only a refresh resolves new pins.
        if (isGenerated(target) && !(check && target === ACTION_PINS)) continue;
        mkdirSync(dirname(join(work, target)), { recursive: true });
        copyFileSync(source, join(work, target));
      }
    }

    const compile = exec('gh', ['aw', 'compile', '--strict'], work);
    if (compile.status !== 0) throw new Error(`gh aw compile --strict failed for ${labId}:\n${compile.output}`);

    const expected = [
      ...sources.map((source) => source.replace(/\.md$/, '.lock.yml')),
      ...SHARED_GENERATED.filter((path) => existsSync(join(work, path))),
    ];
    const problems = [];
    if (!readFileSync(join(work, '.gitattributes')).equals(readFileSync(join(root, '.gitattributes')))) {
      problems.push('gh aw compile changed .gitattributes; add the lines it appended to the repository .gitattributes');
    }
    const labDir = join(root, 'solutions', labId, 'files');
    if (existsSync(join(labDir, ACTION_PINS)) && !existsSync(join(work, ACTION_PINS))) {
      throw new Error(`gh aw did not produce action pins for ${labId}. Check GitHub connectivity before refreshing the solution.`);
    }
    for (const path of expected) {
      const generated = join(work, path);
      if (!existsSync(generated)) {
        problems.push(`${path} was not generated`);
        continue;
      }
      const committed = join(labDir, path);
      const current = existsSync(committed) && readFileSync(committed).equals(readFileSync(generated));
      if (current) continue;
      if (check) problems.push(`${path} is ${existsSync(committed) ? 'stale' : 'missing'}`);
      else {
        mkdirSync(dirname(committed), { recursive: true });
        copyFileSync(generated, committed);
        log(`  updated  solutions/${labId}/files/${path}`);
      }
    }
    for (const path of listFiles(labDir).map((file) => toPosix(relative(labDir, file)))) {
      if (isGenerated(path) && !expected.includes(path)) problems.push(`${path} is no longer generated; delete it`);
    }
    const warnings = compile.output
      .split('\n')
      .filter((line) => /warning:/i.test(line) && !/Fuzzy schedule scattering/.test(line));
    return { lab: labId, problems, warnings, files: expected };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const root = deps.root ?? ROOT;
  if (argv.includes('--help') || argv.includes('-h')) {
    log(USAGE);
    return { help: true };
  }
  const check = argv.includes('--check');
  const unknown = argv.filter((arg) => arg.startsWith('--') && arg !== '--check');
  if (unknown.length) throw new Error(`Unknown option: ${unknown[0]}`);
  const only = argv.filter((arg) => !arg.startsWith('--'));

  const version = exec('gh', ['aw', 'version'], root);
  if (version.status !== 0) throw new Error(`gh aw is not installed. ${USAGE.split('\n').at(-1)}`);
  const installed = version.output.match(/v\d+\.\d+\.\d+\S*/)?.[0] ?? version.output.split('\n')[0];
  const recorded = compilerVersions(root);
  log(`Using gh aw ${installed}. The committed solution lock files record ${recorded.join(', ') || 'no version'}.`);
  if (check && recorded.some((v) => v !== installed)) {
    log(`Note: run npm run solutions:compile to recompile the solutions with ${installed}.`);
  }

  const manifest = loadManifest(root);
  const labs = only.length ? only : manifest.labs.map((lab) => lab.id);
  const results = [];
  for (const labId of labs) {
    if (!manifest.labs.some((lab) => lab.id === labId)) throw new Error(`Unknown lab: ${labId}`);
    const result = compileLab(root, manifest, labId, { check, log });
    if (result.skipped) continue;
    results.push(result);
    const status = result.problems.length ? 'FAIL' : 'ok';
    log(`${status.padEnd(4)} ${labId}: ${result.files.length} generated files${check ? ' checked' : ''}`);
    for (const problem of result.problems) log(`       ${problem}`);
    for (const warning of result.warnings) log(`       ${warning.trim()}`);
  }
  const failed = results.filter((result) => result.problems.length > 0);
  if (failed.length) {
    throw new Error(`${failed.length} lab(s) have problems.${check ? ' Run npm run solutions:compile to update them.' : ''}`);
  }
  return { results };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`solutions:compile: ${error.message}`);
    process.exitCode = 1;
  }
}
