// The workshop guide: which lessons exist, in which order, and how a lesson Markdown file is split into
// steps. The canvas, the tests and the docs all read this file, so the order is defined once.
//
// A lesson file is plain Markdown: an H1 title, an introduction, then one "## Step N: Title" heading per step.
// Sections that follow the steps (for example "## Check yourself") are shown below them. The canvas turns every
// step into a checkbox, so keep each step to one thing a person can finish and verify.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PROGRESS_FILE = '.sdlc-progress.json';
export const PROGRESS_VERSION = 1;

export const MODULES = [
  { id: 'intro', title: 'Welcome' },
  { id: '0', title: 'Foundation' },
  { id: '1', title: 'Analyze the issue' },
  { id: '2', title: 'Assign to Copilot' },
  { id: '3', title: 'Review' },
  { id: '4', title: 'Merge and deploy' },
  { id: '5', title: 'Operate and govern' },
  { id: '6', title: 'Security and quality' },
];

// The workshop has one path. optional: lessons a participant can skip. solution: a lab id for `npm run solution`.
// checks: doctor check ids that tell the participant the lesson is ready. stages: flow stages the lesson exercises.
export const LESSONS = [
  { id: 'intro', module: 'intro', title: 'Welcome and the flow', doc: 'docs/00-introduction.md', minutes: 10, checks: [], stages: [] },
  { id: 'm0-setup', module: '0', title: '0.1 Set up the repository', doc: 'docs/module-0-foundation/01-setup.md', minutes: 20, checks: ['gh-auth', 'repo', 'actions', 'copilot-agent', 'pages', 'labels', 'copilot-workflow-approval'], stages: [] },
  { id: 'm0-baseline', module: '0', title: '0.2 Ship by hand', doc: 'docs/module-0-foundation/02-baseline-deploy.md', minutes: 15, checks: ['pages', 'ci'], stages: ['merged', 'deployed'] },
  { id: 'm0-context', module: '0', title: '0.3 Give Copilot context', doc: 'docs/module-0-foundation/03-context.md', minutes: 15, solution: 'module-0', checks: ['context', 'agent-file', 'copilot-agent'], stages: [] },
  { id: 'analyse', module: '1', title: '1 Analyze with an agentic workflow', doc: 'docs/module-1-analyse/analyse.md', minutes: 30, solution: 'analyse', checks: ['analyst-auth', 'analyst-workflow'], stages: ['issue', 'analysed', 'ready'] },
  { id: 'assign', module: '2', title: '2 Assign to Copilot', doc: 'docs/module-2-assign/assign.md', minutes: 30, solution: 'assign', checks: ['copilot-agent', 'analyst-workflow'], stages: ['assigned', 'pr'] },
  { id: 'review', module: '3', title: '3 Review the pull request', doc: 'docs/module-3-review/review.md', minutes: 30, solution: 'review', checks: ['ruleset', 'copilot-review'], stages: ['ai-review', 'human-review'] },
  { id: 'deploy', module: '4', title: '4 Merge and deploy', doc: 'docs/module-4-merge-deploy/merge-and-deploy.md', minutes: 25, checks: ['pages', 'ci'], stages: ['merged', 'deployed'] },
  { id: 'operate', module: '5', title: '5 Guardrails and the weekly report', doc: 'docs/module-5-operate/operate.md', minutes: 30, solution: 'operate', checks: ['analyst-workflow', 'report-automation'], stages: ['analysed'] },
  { id: 'security', module: '6', optional: true, title: '6 Security and quality (optional)', doc: 'docs/module-6-security-quality/security-and-quality.md', minutes: 60, solution: 'security', checks: ['code-scanning', 'secret-scanning', 'dependabot', 'code-quality', 'ai-scan'], stages: [] },
];

export const SUPPORT_DOCS = [
  { id: 'cheat-sheet', title: 'Cheat sheet', doc: 'docs/cheat-sheet.md' },
  { id: 'facilitator', title: 'Facilitator guide', doc: 'docs/facilitator-guide.md' },
];

// Setup checks become prerequisites when a step first uses or verifies the result, not when it creates it.
const FIRST_CHECK_STEP = {
  'gh-auth': 'm0-setup.3',
  repo: 'm0-setup.3',
  actions: 'm0-setup.3',
  'copilot-agent': 'm0-setup.3',
  'copilot-workflow-approval': 'm0-setup.3',
  labels: 'm0-setup.5',
  pages: 'm0-setup.5',
  ci: 'm0-baseline.4',
  context: 'm0-context.7',
  'agent-file': 'm0-context.7',
  'analyst-auth': 'analyse.5',
  'analyst-workflow': 'analyse.5',
  ruleset: 'review.2',
  'copilot-review': 'review.4',
  'report-automation': 'operate.6',
};

export function contextualChecks(checks, target, lessons) {
  const steps = lessons.flatMap((lesson) => lesson.steps.map((step) => step.id));
  const current = steps.indexOf(target?.stepId);
  const lesson = lessons.find(({ id }) => id === target?.lessonId);
  const sharedPrerequisite = new Set(['gh-auth', 'repo', 'actions']);
  return checks.map((check) => {
    const first = steps.indexOf(FIRST_CHECK_STEP[check.id]);
    const later = current >= 0 && first > current;
    const required = current >= 0 && (lesson?.checks.includes(check.id) ||
      (sharedPrerequisite.has(check.id) && lesson?.module !== 'intro' && !['m0-baseline.1', 'm0-baseline.2', 'm0-context.1', 'm0-context.2', 'm0-context.3', 'm0-context.4', 'm0-context.5'].includes(target.stepId)));
    const guidance = check.status === 'ok' ? 'ready'
      : check.availability === 'plan' ? 'plan'
        : check.availability === 'repository' ? 'unavailable'
          : check.availability === 'not-applicable' ? 'not-applicable'
            : later ? 'later'
              : check.status === 'info' ? 'info'
                : required && !check.optional && check.status === 'fail' ? 'blocking' : 'attention';
    return { ...check, guidance };
  });
}

export function getLesson(id) {
  const lesson = LESSONS.find((l) => l.id === id);
  if (!lesson) throw new Error(`Unknown lesson: ${id}`);
  return lesson;
}

export function lessonsFor({ includeOptional = false } = {}) {
  return LESSONS.filter((lesson) => !lesson.optional || includeOptional);
}

const FENCE = /^\s*(```|~~~)/;
const STEP_HEADING = /^##\s+Step\s+(\d+)\s*[:.\u2014-]\s*(.+?)\s*$/;
const H2 = /^##\s+(.+?)\s*$/;
const H1 = /^#\s+(.+?)\s*$/;

// Splits a lesson's Markdown into title, intro, steps and the sections after them. Headings inside code fences are text.
export function parseLessonMarkdown(markdown, lessonId = 'lesson') {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const result = { title: '', intro: '', steps: [], extras: [] };
  let current = null;
  let intro = [];
  let inFence = false;
  const flush = () => {
    if (!current) return;
    const body = current.lines.join('\n').trim();
    if (current.kind === 'step') result.steps.push({ id: `${lessonId}.${current.number}`, number: current.number, title: current.title, markdown: body });
    else result.extras.push({ title: current.title, markdown: body });
  };
  let seenStep = false;
  for (const line of lines) {
    if (FENCE.test(line)) inFence = !inFence;
    const step = inFence ? null : STEP_HEADING.exec(line);
    const h2 = inFence ? null : H2.exec(line);
    const h1 = inFence ? null : H1.exec(line);
    if (step) {
      flush();
      seenStep = true;
      current = { kind: 'step', number: Number(step[1]), title: step[2], lines: [] };
    } else if (h2 && seenStep) {
      flush();
      current = { kind: 'extra', title: h2[1], lines: [] };
    } else if (h1 && !result.title && !current && !seenStep) {
      result.title = h1[1];
    } else if (current) {
      current.lines.push(line);
    } else {
      intro.push(line);
    }
  }
  flush();
  result.intro = intro.join('\n').trim();
  return result;
}

export function loadLesson(lesson, root = ROOT) {
  const file = join(root, lesson.doc);
  if (!existsSync(file)) return { ...lesson, missing: true, intro: '', steps: [], extras: [] };
  const parsed = parseLessonMarkdown(readFileSync(file, 'utf8'), lesson.id);
  return { ...lesson, heading: parsed.title, intro: parsed.intro, steps: parsed.steps, extras: parsed.extras };
}

export function emptyProgress() {
  return { version: PROGRESS_VERSION, includeOptional: false, steps: {}, updatedAt: null };
}

export function isRepositoryUrl(repo, value) {
  if (typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo) || typeof value !== 'string' || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash &&
      url.pathname.toLowerCase() === `/${repo.toLowerCase()}`;
  } catch {
    return false;
  }
}

export function normalizeProgress(raw) {
  const base = emptyProgress();
  if (!raw || typeof raw !== 'object') return base;
  const steps = {};
  for (const [id, done] of Object.entries(raw.steps ?? {})) {
    if (done === true && /^[a-z0-9-]+\.\d+$/.test(id)) steps[id] = true;
  }
  const pin = raw.issuePin;
  return {
    version: PROGRESS_VERSION,
    includeOptional: raw.includeOptional === true,
    steps,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    ...(pin && isRepositoryUrl(pin.repo, pin.repoUrl) && Number.isSafeInteger(pin.number) && pin.number > 0
      ? { issuePin: { repo: pin.repo, repoUrl: pin.repoUrl, number: pin.number } } : {}),
  };
}

export function readProgress(root = ROOT) {
  const file = join(root, PROGRESS_FILE);
  if (!existsSync(file)) return emptyProgress();
  try {
    return normalizeProgress(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return emptyProgress();
  }
}

// Written next to the lessons, in the participant's own checkout (the file is git-ignored). Tmp file + rename keeps it whole.
export function writeProgress(progress, root = ROOT) {
  const file = join(root, PROGRESS_FILE);
  const tmp = `${file}.${process.pid}.tmp`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(tmp, `${JSON.stringify(normalizeProgress(progress), null, 2)}\n`);
  renameSync(tmp, file);
  return file;
}
export function setStep(progress, stepId, done, now = new Date()) {
  if (!/^[a-z0-9-]+\.\d+$/.test(stepId)) throw new Error(`Invalid step id: ${stepId}`);
  const steps = { ...progress.steps };
  if (done) steps[stepId] = true;
  else delete steps[stepId];
  return { ...progress, steps, updatedAt: now.toISOString() };
}

// Counts the steps of the selected lessons. lessons: the result of loadLesson for each selected lesson.
export function summarizeProgress(progress, lessons) {
  const byLesson = lessons.map((lesson) => {
    const total = lesson.steps.length;
    const done = lesson.steps.filter((step) => progress.steps[step.id]).length;
    return { id: lesson.id, total, done, complete: total > 0 && done === total };
  });
  const total = byLesson.reduce((sum, l) => sum + l.total, 0);
  const done = byLesson.reduce((sum, l) => sum + l.done, 0);
  return { total, done, percent: total === 0 ? 0 : Math.round((done / total) * 100), byLesson };
}

// The first lesson with an unfinished step, so the canvas can open where the participant stopped.
export function nextStep(progress, lessons) {
  for (const lesson of lessons) {
    const step = lesson.steps.find((s) => !progress.steps[s.id]);
    if (step) return { lessonId: lesson.id, stepId: step.id };
  }
  return null;
}
