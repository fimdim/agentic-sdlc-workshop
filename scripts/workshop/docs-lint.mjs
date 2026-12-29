#!/usr/bin/env node
// Checks that lessons split into steps, Markdown fits the canvas, relative links resolve, and
// branding stays consistent. The root README also supports images and collapsible previews.
// Usage: node scripts/workshop/docs-lint.mjs [path ...]   (no path: every lesson, support doc and README)

import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LESSONS, ROOT, SUPPORT_DOCS, parseLessonMarkdown } from './guide.mjs';

// The workshop is its own thing: no references to where its ideas came from, and no stale product names.
export const FORBIDDEN = [/\bBFF\b/i, /Bright\s*Factory/i, /Brightboard/i];
const FENCE = /^\s*(```|~~~)/;
const STEP_LIKE = /^##\s+Step\b/;
const STEP_HEADING = /^##\s+Step\s+(\d+)\s*[:.\u2014-]\s*(.+?)\s*$/;

const toPosix = (path) => path.split(sep).join('/');

function listMarkdown(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listMarkdown(path) : entry.name.endsWith('.md') ? [path] : [];
  });
}

export function allDocFiles(root = ROOT) {
  const files = new Set([join(root, 'README.md'), ...listMarkdown(join(root, 'docs'))]);
  for (const lesson of LESSONS) files.add(join(root, lesson.doc));
  for (const doc of SUPPORT_DOCS) files.add(join(root, doc.doc));
  return [...files];
}

// Strips code fences and inline code so tag-like text inside them is not reported.
function proseLines(text) {
  const out = [];
  let inFence = false;
  text.split('\n').forEach((line, index) => {
    if (FENCE.test(line)) {
      inFence = !inFence;
      return;
    }
    if (!inFence) out.push({ line: index + 1, text: line.replace(/`[^`]*`/g, '') });
  });
  return out;
}

export function lintFile(file, root = ROOT) {
  const rel = toPosix(relative(root, file));
  const isReadme = rel === 'README.md';
  const problems = [];
  const add = (line, message) => problems.push(`${rel}${line ? `:${line}` : ''}: ${message}`);
  if (!existsSync(file)) return [`${rel}: file is missing`];
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

  for (const pattern of FORBIDDEN) {
    const match = pattern.exec(text);
    if (match) add(text.slice(0, match.index).split('\n').length, `contains "${match[0]}"`);
  }

  for (const { line, text: prose } of proseLines(text)) {
    if (!isReadme && /!\[[^\]]*\]\(/.test(prose)) add(line, 'images are not supported; describe what the reader sees');
    const html = prose.replace(/<!--.*?-->/g, '');
    const checkedHtml = isReadme ? html.replace(/<\/?(?:details|summary)>/g, '') : html;
    if (/<\/?[a-zA-Z][^>]*>/.test(checkedHtml)) add(line, 'raw HTML; wrap placeholders in backticks');
    if (STEP_LIKE.test(prose) && !STEP_HEADING.test(prose)) add(line, 'step headings look like "## Step 1: Title"');
    for (const match of prose.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const path = target.split('#')[0];
      if (path && !existsSync(resolve(dirname(file), path))) add(line, `link target does not exist: ${target}`);
    }
  }

  const lesson = LESSONS.find((l) => toPosix(join(root, l.doc)) === toPosix(file) || resolve(root, l.doc) === resolve(file));
  if (lesson) {
    const parsed = parseLessonMarkdown(text, lesson.id);
    if (!parsed.title) add(0, 'a lesson starts with an H1 title');
    if (parsed.steps.length < 2) add(0, 'a lesson has at least two "## Step N: Title" steps');
    parsed.steps.forEach((step, index) => {
      if (step.number !== index + 1) add(0, `steps must be numbered 1, 2, 3 in order; found Step ${step.number} at position ${index + 1}`);
      if (!step.markdown.trim()) add(0, `Step ${step.number} is empty`);
    });
  }
  return problems;
}

export function lintDocs(root = ROOT, only = []) {
  const files = only.length > 0 ? only.map((path) => resolve(root, path)) : allDocFiles(root);
  return files.flatMap((file) => lintFile(file, root));
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  const only = process.argv.slice(2);
  const problems = lintDocs(ROOT, only);
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    console.error(`\n${problems.length} problem(s).`);
    process.exitCode = 1;
  } else {
    console.log(`Docs OK${only.length > 0 ? ` (${only.join(', ')})` : ''}.`);
  }
}
