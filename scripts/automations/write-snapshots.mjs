#!/usr/bin/env node
// Maintainer tool: writes the automation part of the Module 5 solution (solutions/operate/automations/) from definitions.mjs,
// so the snapshots can never drift from the scripts. --check compares instead of writing.

import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WORKSHOP_LABELS } from '../workshop/flow.mjs';
import {
  GROUP_DESCRIPTION,
  GROUP_NAME,
  ROOT,
  buildReportPayload,
} from './definitions.mjs';
import { buildSnapshotFiles, writeSnapshot } from './snapshot.mjs';

export const LAB_SNAPSHOTS = {
  operate: { title: 'weekly factory report', build: (opts) => [buildReportPayload({}, opts.readPrompt)] },
};

const LABELS = WORKSHOP_LABELS.map(({ name, color, description }) => ({ name, color, description }));

export function labSnapshot(labId, options = {}) {
  const lab = LAB_SNAPSHOTS[labId];
  if (!lab) throw new Error(`Unknown automation lab: ${labId}`);
  const automations = lab.build(options).map((payload) => ({ ...payload, group: GROUP_NAME }));
  return buildSnapshotFiles(automations, { groups: [{ name: GROUP_NAME, description: GROUP_DESCRIPTION }], labels: LABELS });
}

export function snapshotDir(labId, root = ROOT) {
  return join(root, 'solutions', labId, 'automations');
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const root = deps.root ?? ROOT;
  const check = argv.includes('--check');
  const unknown = argv.filter((arg) => arg !== '--check');
  if (unknown.length > 0) throw new Error(`Unknown option: ${unknown[0]}`);
  const problems = [];
  for (const labId of Object.keys(LAB_SNAPSHOTS)) {
    const { manifest, files } = labSnapshot(labId, deps);
    const dir = snapshotDir(labId, root);
    if (check) {
      const expected = { ...files, 'manifest.json': `${JSON.stringify(manifest, null, 2)}\n` };
      for (const [file, text] of Object.entries(expected)) {
        const path = join(dir, file);
        const actual = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : null;
        if (actual !== text) problems.push(`solutions/${labId}/automations/${file} is ${actual === null ? 'missing' : 'stale'}`);
      }
    } else {
      writeSnapshot(dir, manifest, files);
      log(`Wrote solutions/${labId}/automations (${LAB_SNAPSHOTS[labId].title}).`);
    }
  }
  if (problems.length > 0) {
    throw new Error(`${problems.join('\n')}\nRun: node scripts/automations/write-snapshots.mjs`);
  }
  if (check) log('Automation snapshots match definitions.mjs.');
  return { problems };
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`write-snapshots: ${error.message}`);
    process.exitCode = 1;
  }
}
