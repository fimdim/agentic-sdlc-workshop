import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { WORKSHOP_LABELS } from '../scripts/workshop/flow.mjs';
import { CHECK_DEFS, collectFacts, evaluate, formatReport, run as runDoctor } from '../scripts/workshop/doctor.mjs';
import { createGh } from '../scripts/workshop/gh.mjs';
import { LESSONS, MODULES, ROOT, emptyProgress, lessonsFor, loadLesson, nextStep, normalizeProgress, parseLessonMarkdown, setStep, summarizeProgress } from '../scripts/workshop/guide.mjs';
import { run as runLabels } from '../scripts/workshop/labels.mjs';
import { run as runReset } from '../scripts/workshop/reset.mjs';
import { loadSeedIssues, run as runSeed } from '../scripts/workshop/seed-issues.mjs';
import { RULESET_NAME, buildRuleset, parseParts, run as runSetup } from '../scripts/workshop/setup.mjs';
import { lintDocs } from '../scripts/workshop/docs-lint.mjs';
import { compilerVersions } from '../scripts/workshop/compile-solutions.mjs';
import { run as runApply } from '../scripts/automations/apply.mjs';
import { buildReportPayload, GROUP_NAME } from '../scripts/automations/definitions.mjs';
import { driftReport, verifySaved } from '../scripts/automations/snapshot.mjs';
import { run as runSnapshotCheck } from '../scripts/automations/write-snapshots.mjs';

const silent = () => {};
const ok = (value) => ({ code: 0, stdout: typeof value === 'string' ? value : JSON.stringify(value), stderr: '' });
const fail = (message, code = 1) => ({ code, stdout: '', stderr: message });

/* Lessons and progress */

test('the lesson parser splits steps and extras, and ignores headings inside code fences', () => {
  const parsed = parseLessonMarkdown('# Title\n\nIntro.\n\n## Step 1: One\n\n```bash\n## Step 9: not a step\n```\n\n## Step 2: Two\n\nText\n\n## Check yourself\n\n- ok\n', 'x');
  assert.equal(parsed.title, 'Title');
  assert.equal(parsed.intro, 'Intro.');
  assert.deepEqual(parsed.steps.map((s) => s.id), ['x.1', 'x.2']);
  assert.match(parsed.steps[0].markdown, /not a step/);
  assert.equal(parsed.extras[0].title, 'Check yourself');
});

test('lesson ids are unique, every module exists, and one path lists every lesson in module order', () => {
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
  for (const lesson of LESSONS) assert.ok(MODULES.some((m) => m.id === lesson.module), lesson.id);
  const order = MODULES.map((m) => m.id);
  const core = lessonsFor();
  assert.deepEqual(core.map((l) => order.indexOf(l.module)), [...core.map((l) => order.indexOf(l.module))].sort((a, b) => a - b));
  assert.deepEqual(core.filter((l) => ['1', '2', '5'].includes(l.module)).map((l) => l.id), ['analyse', 'assign', 'operate']);
  assert.ok(!core.some((l) => l.id === 'security'));
  assert.ok(lessonsFor({ includeOptional: true }).some((l) => l.id === 'security'));
});

test('progress is validated, counted and points at the next step', () => {
  const saved = normalizeProgress({ path: 'A', steps: { 'a1.1': true, 'a1.2': false, '../x.1': true } });
  assert.deepEqual(saved.steps, { 'a1.1': true });
  assert.equal('path' in saved, false);
  assert.deepEqual(normalizeProgress('nope'), emptyProgress());
  assert.throws(() => setStep(emptyProgress(), 'bad id', true), /Invalid step id/);
  const lessons = [{ id: 'a1', steps: [{ id: 'a1.1' }, { id: 'a1.2' }] }, { id: 'b1', steps: [{ id: 'b1.1' }] }];
  let progress = setStep(emptyProgress(), 'a1.1', true);
  assert.deepEqual(nextStep(progress, lessons), { lessonId: 'a1', stepId: 'a1.2' });
  progress = setStep(progress, 'a1.2', true);
  assert.deepEqual(nextStep(progress, lessons), { lessonId: 'b1', stepId: 'b1.1' });
  const summary = summarizeProgress(progress, lessons);
  assert.equal(summary.percent, 67);
  assert.equal(summary.byLesson[0].complete, true);
  assert.equal(nextStep(setStep(progress, 'b1.1', true), lessons), null);
});

/* Documentation and branding */

const TEXT_EXTENSIONS = new Set(['.md', '.mjs', '.js', '.json', '.yml', '.yaml', '.html', '.css', '.txt']);
function textFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', '.sdlc-tmp'].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) textFiles(path, found);
    else if (TEXT_EXTENSIONS.has(entry.name.slice(entry.name.lastIndexOf('.'))) && statSync(path).size < 2_000_000) found.push(path);
  }
  return found;
}

test('no text file uses the names of the ideas this workshop is based on', () => {
  const forbidden = [/\bBFF\b/i, /Bright\s*Factory/i, /Brightboard/i];
  const offenders = [];
  for (const file of textFiles(ROOT)) {
    if (file.endsWith('tests\\workshop.test.mjs') || file.endsWith('tests/workshop.test.mjs') || file.endsWith('docs-lint.mjs')) continue;
    const text = readFileSync(file, 'utf8');
    for (const pattern of forbidden) if (pattern.test(text)) offenders.push(`${relative(ROOT, file)}: ${pattern}`);
  }
  assert.deepEqual(offenders, []);
});

test('lock files download packages from the public npm registry only', () => {
  const offenders = [];
  for (const file of textFiles(ROOT).filter((f) => f.endsWith('package-lock.json'))) {
    for (const [, url] of readFileSync(file, 'utf8').matchAll(/"resolved": "([^"]+)"/g)) {
      if (!url.startsWith('https://registry.npmjs.org/')) offenders.push(`${relative(ROOT, file)}: ${url}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('every lesson and support doc exists, splits into steps and links to files that exist', () => {
  assert.deepEqual(lintDocs(ROOT), []);
});

test('docs lint allows collapsible image previews only in the root README and still checks image paths', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'sdlc-docs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const preview = '<details>\n<summary>Guide preview</summary>\n\n![Canvas guide](guide.png)\n\n</details>\n';
  writeFileSync(join(root, 'README.md'), preview);
  writeFileSync(join(root, 'lesson.md'), preview);

  assert.deepEqual(lintDocs(root, ['README.md']), ['README.md:4: link target does not exist: guide.png']);
  const lessonProblems = lintDocs(root, ['lesson.md']).join('\n');
  assert.match(lessonProblems, /raw HTML/);
  assert.match(lessonProblems, /images are not supported/);
});

test('each lesson stays within four to eight steps and every step says what you should see', () => {
  for (const lesson of LESSONS) {
    const loaded = loadLesson(lesson);
    assert.ok(loaded.steps.length >= 4 && loaded.steps.length <= 8, `${lesson.id} has ${loaded.steps.length} steps`);
    for (const step of loaded.steps) assert.match(step.markdown, /you should/i, `${step.id} does not say what to expect`);
  }
});

/* Solutions */

test('the solutions manifest points at real files and real prerequisites', () => {
  const { labs } = JSON.parse(readFileSync(join(ROOT, 'solutions', 'manifest.json'), 'utf8'));
  const ids = labs.map((lab) => lab.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const lesson of LESSONS.filter((l) => l.solution)) assert.ok(ids.includes(lesson.solution), `${lesson.id} needs lab ${lesson.solution}`);
  for (const lab of labs) {
    for (const required of lab.requires ?? []) assert.ok(ids.includes(required), `${lab.id} requires ${required}`);
    const folder = join(ROOT, 'solutions', lab.id, lab.automations ? 'automations' : 'files');
    assert.ok(existsSync(folder) && readdirSync(folder).length > 0, `${lab.id} has no ${lab.automations ? 'automations' : 'files'}`);
  }
});

test('the agentic workflow solutions ship compiled lock files next to their sources', () => {
  for (const lab of ['analyse', 'assign']) {
    const dir = join(ROOT, 'solutions', lab, 'files', '.github', 'workflows');
    const sources = readdirSync(dir).filter((name) => name.endsWith('.md'));
    assert.ok(sources.length > 0, `${lab} has no workflow source`);
    for (const source of sources) assert.ok(existsSync(join(dir, source.replace(/\.md$/, '.lock.yml'))), `${lab}/${source} has no lock file`);
  }
});

test('both compiled analysts can read issues and publish a verdict or a no-op', () => {
  for (const lab of ['analyse', 'assign']) {
    const lock = readFileSync(join(ROOT, 'solutions', lab, 'files', '.github', 'workflows', 'issue-analyst.lock.yml'), 'utf8');
    const manifest = JSON.parse(lock.match(/^# gh-aw-manifest: (.+)$/m)[1]);
    const analyst = Object.values(manifest.agent_metadata).find((agent) => agent.name === 'issue-analyst');
    for (const tool of ['github/issue_read', 'safeoutputs/add_labels', 'safeoutputs/add_comment', 'safeoutputs/noop']) {
      const [server, name] = tool.split('/');
      assert.ok(manifest.mcp_servers.find((s) => s.name === server)?.tools.includes(name), `${lab}: missing ${tool}`);
      assert.ok(analyst.tools.includes(tool) || analyst.tools.includes(`${server}/*`), `${lab}: analyst cannot access ${tool}`);
    }
    if (lock.includes('GH_AW_MCP_CLI_SERVERS_LIST:')) {
      assert.ok(analyst.tools.includes('execute'), `${lab}: issue-analyst cannot run the MCP CLI wrappers`);
    }
  }
});

test('Module 2 adds only a daily AI credit cap and neither analyst can assign anyone', () => {
  const read = (lab, file) => readFileSync(join(ROOT, 'solutions', lab, 'files', '.github', 'workflows', file), 'utf8');
  const lines = (lab) => read(lab, 'issue-analyst.md').split(/\r?\n/);
  assert.deepEqual(lines('assign').filter((line) => line !== 'max-daily-ai-credits: 1000'), lines('analyse'));
  assert.match(read('assign', 'issue-analyst.lock.yml'), /GH_AW_MAX_DAILY_AI_CREDITS: "1000"/);
  for (const lab of ['analyse', 'assign']) assert.doesNotMatch(read(lab, 'issue-analyst.lock.yml'), /assign_to_agent|GH_AW_AGENT_TOKEN/i, lab);
  // The weekly report automation opens an issue, which triggers the analyst: it must not analyze the report.
  for (const lab of ['analyse', 'assign']) assert.match(read(lab, 'issue-analyst.md'), /title starts with `\[factory report\]`[^\n]*`noop`/, lab);
});

test('the solution lock files record one gh-aw version, which aw-lint reads instead of pinning one', () => {
  const versions = compilerVersions(ROOT);
  assert.equal(versions.length, 1, `the lock files record several gh-aw versions: ${versions.join(', ')}`);
  assert.match(versions[0], /^v\d+\.\d+\.\d+$/);
  const lint = readFileSync(join(ROOT, 'solutions', 'operate', 'files', '.github', 'workflows', 'aw-lint.yml'), 'utf8');
  assert.match(lint, /compiler_version/);
  assert.doesNotMatch(lint, /v\d+\.\d+\.\d+|--pin/);
});

/* Seed issues */

test('the seed issues follow the flow: unique keys, expected verdicts and no labels', () => {
  const issues = loadSeedIssues();
  assert.equal(new Set(issues.map((i) => i.key)).size, issues.length);
  assert.deepEqual(new Set(issues.map((i) => i.expected)), new Set(['ready', 'needs-info', 'blocked']));
  assert.equal(new Set(issues.map((i) => i.title)).size, issues.length);
  assert.ok(issues.every((i) => i.labels.length === 0));
});

/* Scripts with a fake gh */

function fakeGh(handlers, calls = []) {
  return (args, input) => {
    calls.push({ args, input });
    const line = args.join(' ');
    for (const [pattern, handler] of handlers) {
      if (pattern.test(line)) return typeof handler === 'function' ? handler(args, input) : handler;
    }
    return fail(`unexpected: ${line}`);
  };
}
const authOk = [/^auth status/, ok('Logged in')];
const repoOk = [/^repo view/, ok({ nameWithOwner: 'ada/demo', visibility: 'PRIVATE', defaultBranchRef: { name: 'main' }, url: 'u', isTemplate: false })];
const writes = (calls) => calls.filter(({ args }) => args.includes('-X') || ['create', 'close', 'edit', 'delete'].includes(args[1]));

test('labels, seed, reset and setup send nothing to GitHub unless --apply is given', () => {
  const calls = [];
  const runner = fakeGh([], calls);
  runLabels([], { runner, log: silent });
  runSeed([], { runner, log: silent });
  runSetup([], { runner, log: silent });
  assert.equal(calls.length, 0);
});

test('labels --apply creates every workshop label with --force', () => {
  const calls = [];
  runLabels(['--apply', '--repo', 'ada/demo'], { runner: fakeGh([authOk, [/^label create/, ok('')]], calls), log: silent });
  const created = calls.filter(({ args }) => args[1] === 'create').map(({ args }) => args[2]);
  assert.deepEqual(created, WORKSHOP_LABELS.map((l) => l.name));
  assert.ok(calls.filter(({ args }) => args[1] === 'create').every(({ args }) => args.includes('--force') && args.includes('ada/demo')));
});

test('seed --apply skips an issue whose title exists and creates the rest', () => {
  const calls = [];
  const [first] = loadSeedIssues();
  const result = runSeed(['--apply', '--repo', 'ada/demo'], {
    runner: fakeGh([authOk, [/^issue list/, ok([{ title: first.title }])], [/^issue create/, ok('https://github.com/ada/demo/issues/1\n')]], calls),
    log: silent,
  });
  assert.deepEqual(result.skipped, [first.key]);
  assert.equal(result.created.length, loadSeedIssues().length - 1);
  assert.throws(() => runSeed(['--only', 'nope'], { log: silent }), /Unknown issue keys/);
});

test('reset only closes seed issues and Copilot pull requests, and deletes copilot branches', () => {
  const calls = [];
  const [seed] = loadSeedIssues();
  const result = runReset(['--apply', '--repo', 'ada/demo'], {
    runner: fakeGh([
      authOk,
      repoOk,
      [/^issue list/, ok([{ number: 1, title: seed.title }, { number: 2, title: 'My own issue' }])],
      [/^pr list/, ok([{ number: 5, title: 'Fix', headRefName: 'copilot/fix', author: { login: 'Copilot' } }, { number: 6, title: 'Mine', headRefName: 'feature', author: { login: 'ada' } }])],
      [/matching-refs/, ok('refs/heads/copilot/fix\nrefs/heads/copilot/old\n')],
      [/^issue close/, ok('')],
      [/^pr close/, ok('')],
      [/DELETE/, ok('')],
    ], calls),
    log: silent,
  });
  assert.deepEqual(result.issues.map((i) => i.number), [1]);
  assert.deepEqual(result.prs.map((p) => p.number), [5]);
  assert.deepEqual(result.deleted.sort(), ['copilot/fix', 'copilot/old']);
  const closed = calls.filter(({ args }) => args[1] === 'close').map(({ args }) => args[2]);
  assert.deepEqual(closed.sort(), ['1', '5']);
});

test('setup builds the ruleset the lessons describe, and --solo adds an admin pull-request bypass', () => {
  const normal = buildRuleset();
  const types = normal.rules.map((r) => r.type);
  assert.deepEqual(types, ['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks', 'copilot_code_review']);
  assert.equal(normal.rules.find((r) => r.type === 'pull_request').parameters.required_approving_review_count, 1);
  assert.deepEqual(normal.rules.find((r) => r.type === 'required_status_checks').parameters.required_status_checks, [{ context: 'test' }]);
  assert.deepEqual(normal.bypass_actors, []);
  assert.equal(buildRuleset({ solo: true }).bypass_actors[0].bypass_mode, 'pull_request');
  assert.deepEqual(parseParts('ruleset,labels'), ['labels', 'ruleset']);
  assert.throws(() => parseParts('nope'), /Unknown part/);
});

test('Module 0 setup previews the approval check offline and only reads the Copilot policy on apply', () => {
  const calls = [];
  const lines = [];
  const deps = {
    runner: fakeGh([
      authOk, repoOk, [/^label create/, ok('')], [/\/pages$/, ok({ build_type: 'workflow' })],
      [/\/copilot\/cloud-agent\/configuration$/, ok({ require_actions_workflow_approval: true })],
    ], calls),
    log: (line) => lines.push(line),
  };
  const args = ['--only', 'labels,pages', '--repo', 'ada/demo'];
  runSetup(args, deps);
  assert.equal(calls.length, 0);
  assert.match(lines.join('\n'), /Copilot workflow approval.*read-only/i);
  lines.length = 0;
  runSetup([...args, '--apply'], deps);
  const policyCalls = calls.filter(({ args }) => args.includes('/repos/ada/demo/copilot/cloud-agent/configuration'));
  assert.equal(policyCalls.length, 1);
  assert.ok(policyCalls[0].args.includes('GET'));
  assert.match(lines.join('\n'), /Approve and run workflows.*Require approval for workflow runs/);
});

test('setup warns without failing when the Copilot policy is inaccessible', () => {
  const runner = fakeGh([
    authOk, repoOk, [/^label create/, ok('')],
    [/\/copilot\/cloud-agent\/configuration$/, fail('gh: Forbidden (HTTP 403)')],
  ]);
  const setup = runSetup(['--apply', '--only', 'labels'], { runner, log: silent });
  const policy = setup.results.find((step) => step.step === 'Copilot workflow approval');
  assert.equal(policy.status, 'warn');
  assert.match(policy.detail, /Could not check.*403.*Require approval for workflow runs/);
});

test('setup --apply --only ruleset creates or updates the ruleset by name and reports plan limits', () => {
  const calls = [];
  const created = runSetup(['--apply', '--only', 'ruleset', '--repo', 'ada/demo'], {
    runner: fakeGh([authOk, repoOk, [/GET .*\/rulesets|rulesets\?per_page/, ok([])], [/POST/, ok({ id: 42 })]], calls),
    log: silent,
  });
  assert.equal(created.results[0].status, 'done');
  assert.match(created.results[0].detail, /created ruleset 42/);
  assert.equal(calls.filter(({ args }) => args.some((a) => /pages|labels|cloud-agent/.test(a))).length, 0);
  const body = JSON.parse(calls.find(({ args }) => args.includes('POST')).input);
  assert.equal(body.name, RULESET_NAME);

  const updated = runSetup(['--apply', '--only', 'ruleset', '--repo', 'ada/demo'], {
    runner: fakeGh([authOk, repoOk, [/rulesets\?per_page/, ok([{ id: 7, name: RULESET_NAME }])], [/PUT/, ok({})]]),
    log: silent,
  });
  assert.match(updated.results[0].detail, /updated ruleset 7/);

  const previous = process.exitCode;
  const blocked = runSetup(['--apply', '--only', 'ruleset', '--repo', 'ada/demo'], {
    runner: fakeGh([authOk, repoOk, [/rulesets\?per_page/, fail('gh: Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)')]]),
    log: silent,
  });
  assert.equal(blocked.results[0].status, 'failed');
  assert.match(blocked.results[0].detail, /Upgrade to GitHub Pro/);
  process.exitCode = previous;
});

/* Doctor */

const allFiles = ['.github/workflows/ci.yml', '.github/workflows/deploy.yml', '.github/copilot-instructions.md', '.github/agents/issue-analyst.agent.md', '.github/workflows/issue-analyst.md', '.github/workflows/issue-analyst.lock.yml', '.github/dependabot.yml'];
const analystLock = '.github/workflows/issue-analyst.lock.yml';
const sharedReport = (extra = {}) => ({ name: 'Weekly factory report', type: 'shared', enabled: true, tools: [], tag_ids: ['g1'], ...extra });
const healthy = (extra = {}) => ({
  repo: 'ada/demo', collectedAt: 'now', errors: {}, auth: { ok: true, login: 'ada' }, visibility: 'PRIVATE', isPrivate: true, defaultBranch: 'main',
  actionsEnabled: true, pages: { exists: true, buildType: 'workflow', url: 'https://ada.github.io/demo/' }, labels: WORKSHOP_LABELS.map((l) => l.name),
  branchRules: [{ type: 'pull_request' }, { type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'test' }] } }, { type: 'copilot_code_review' }],
  files: allFiles, ownerType: 'Organization', workflowAuth: { builtIn: true, assigns: false }, secrets: [], copilotAssignable: true, workflowApprovalRequired: true,
  automations: [sharedReport()],
  automationGroups: [{ id: 'g1', name: GROUP_NAME }],
  codeScanning: { state: 'not-configured' }, codeQuality: { state: 'not-configured' }, vulnerabilityAlerts: false, securityAndAnalysis: {}, ...extra,
});
const statusById = (report) => Object.fromEntries(report.checks.map((c) => [c.id, c.status]));
const checkOf = (extra, id) => evaluate(healthy(extra)).checks.find((c) => c.id === id);

test('the doctor passes a healthy repository with the analyst workflow and the report automation', () => {
  const report = evaluate(healthy());
  assert.equal(report.summary.fail, 0, JSON.stringify(report.checks.filter((c) => c.status === 'fail')));
  assert.equal(report.summary.warn, 0, JSON.stringify(report.checks.filter((c) => c.status === 'warn')));
  assert.equal(report.ready, true);
  assert.equal(report.checks.length, CHECK_DEFS.length);
  const text = formatReport(report);
  assert.match(text, /0 to fix/);
  assert.match(text, /Issue analyst: agentic workflow/);
  assert.match(text, /Weekly report: Copilot automation/);
  assert.doesNotMatch(text, /Path [AB]/);
});

test('Doctor reports the Copilot workflow policy without affecting readiness', () => {
  assert.ok(LESSONS.find((lesson) => lesson.id === 'm0-setup').checks.includes('copilot-workflow-approval'));
  for (const [response, status, expected] of [
    [ok({ require_actions_workflow_approval: true }), 'info', /Approve and run workflows/],
    [ok({ require_actions_workflow_approval: false, mcp_config: 'unrelated' }), 'info', /run automatically/],
    [fail('gh: Not Found (HTTP 404)'), 'warn', /Could not check.*404/],
    [ok({}), 'warn', /Could not check/],
    [ok({ require_actions_workflow_approval: 'false' }), 'warn', /Could not check/],
    [ok('unrelated invalid JSON'), 'warn', /Could not check/],
  ]) {
    const runner = fakeGh([
      authOk, repoOk, [/^api user/, ok({ login: 'ada' })],
      [/\/repos\/ada\/demo\/copilot\/cloud-agent\/configuration$/, response],
    ]);
    const facts = collectFacts(createGh(runner));
    assert.doesNotMatch(JSON.stringify(facts), /unrelated/);
    const report = evaluate(healthy({ workflowApprovalRequired: facts.workflowApprovalRequired, errors: facts.errors }));
    const check = report.checks.find((item) => item.id === 'copilot-workflow-approval');
    assert.equal(check.status, status);
    assert.match(check.detail, expected);
    assert.equal(report.ready, true);
    if (check.status === 'warn') assert.match(check.fix, /Require approval for workflow runs/);
  }
});

test('doctor needs no saved choice, reads the automations and reads secrets only for a deployed analyst', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'sdlc-doctor-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const calls = [];
  const deps = { root, log: silent, runner: fakeGh([authOk, repoOk, [/^api user/, ok({ login: 'ada' })]], calls) };
  assert.throws(() => runDoctor(['--path', 'A'], deps), /Unknown option: --path/);
  assert.equal(calls.length, 0);
  const report = runDoctor([], deps);
  assert.equal('path' in report, false);
  assert.ok(calls.some(({ args }) => args.join(' ').includes('/automations?')));
  assert.ok(!calls.some(({ args }) => args.join(' ').includes('/actions/secrets')));
  assert.equal(existsSync(join(root, '.sdlc-progress.json')), false, 'the doctor never writes progress');
});

test('the doctor names the fix for each failure', () => {
  const publicRepo = evaluate(healthy({ isPrivate: false, visibility: 'PUBLIC' }));
  assert.equal(statusById(publicRepo).repo, 'ok');
  assert.equal(publicRepo.ready, true);
  const unavailable = checkOf({ isPrivate: false, visibility: 'PUBLIC', automations: null, errors: { automations: 'gh: Not Found (HTTP 404)' } }, 'report-automation');
  assert.equal(unavailable.status, 'warn');
  assert.match(unavailable.fix, /private copy/);

  const report = (automations, extra = {}) => checkOf({ automations, ...extra }, 'report-automation');
  assert.match(report([sharedReport()]).detail, /"Weekly factory report" is shared, enabled and in the group "Agentic SDLC workshop"/);
  const missing = report([{ name: 'Something else', type: 'shared', enabled: true, tag_ids: ['g1'] }]);
  assert.equal(missing.status, 'fail');
  assert.match(missing.detail, /Module 5/);
  assert.equal(missing.fix, 'Run: npm run automations -- --apply');
  assert.equal(report([sharedReport({ type: 'personal' })]).status, 'fail', 'a personal report does not count');
  const outside = report([sharedReport({ tag_ids: [] })]);
  assert.equal(outside.status, 'warn');
  assert.match(outside.detail, /is not in the group/);
  assert.equal(outside.fix, 'Run: npm run automations -- --apply');
  assert.match(report([sharedReport(), sharedReport({ type: 'personal', tag_ids: [] })]).detail, /personal "Weekly factory report" duplicates the shared automation/);
  assert.match(report([sharedReport({ enabled: false })]).detail, /is disabled/);
  assert.equal(report([sharedReport({ tag_ids: [] })], { automationGroups: [] }).status, 'warn', 'the workshop group is missing');
  const unknown = report([sharedReport({ tag_ids: undefined })], { automationGroups: null });
  assert.equal(unknown.status, 'ok');
  assert.match(unknown.detail, /group not checked/);

  const broken = evaluate(healthy({ pages: { exists: false }, labels: [], files: [], branchRules: [], secrets: ['COPILOT_GITHUB_TOKEN'], copilotAssignable: false, workflowAuth: null }));
  const status = statusById(broken);
  for (const id of ['pages', 'labels', 'ci', 'context', 'agent-file', 'ruleset', 'copilot-review', 'analyst-workflow', 'copilot-agent']) assert.equal(status[id], 'fail', id);
  assert.equal(status['analyst-auth'], 'warn', 'authentication is unknown until the workflow is deployed');
  assert.ok(broken.checks.filter((c) => c.status === 'fail').every((c) => c.fix), 'every failure has a fix');
  assert.match(broken.checks.find((c) => c.id === 'analyst-workflow').fix, /npm run solution -- analyse --apply/);
});

test('the doctor accepts built-in analyst authentication regardless of repository ownership', () => {
  for (const ownerType of ['User', 'Organization', null]) {
    const report = evaluate(healthy({ ownerType, secrets: null }));
    const auth = report.checks.find((c) => c.id === 'analyst-auth');
    assert.equal(auth.status, 'ok', auth.detail);
    assert.match(auth.detail, /GITHUB_TOKEN configured/);
    assert.equal(auth.fix, undefined);
    assert.equal(report.ready, true);
  }
});

test('the doctor checks the Copilot authentication of the deployed analyst workflow', () => {
  const auth = (extra) => checkOf(extra, 'analyst-auth');
  const builtIn = auth({ ownerType: 'User', secrets: ['COPILOT_GITHUB_TOKEN'] });
  assert.match(builtIn.detail, /GITHUB_TOKEN configured/, 'adding a PAT alone cannot override the permission');
  assert.equal(auth({ workflowAuth: null, errors: { workflowAuth: 'Missing gh-aw secret manifest' } }).status, 'warn');
  const pat = { ownerType: 'User', workflowAuth: { builtIn: false, assigns: false } };
  assert.equal(auth(pat).status, 'fail');
  assert.match(auth(pat).detail, /Missing: COPILOT_GITHUB_TOKEN/);
  assert.equal(auth({ ...pat, secrets: null }).status, 'warn');
  assert.equal(auth({ ...pat, secrets: ['COPILOT_GITHUB_TOKEN'] }).status, 'ok');

  const leftover = auth({ workflowAuth: { builtIn: true, assigns: true } });
  assert.equal(leftover.status, 'warn');
  assert.match(leftover.detail, /can assign Copilot itself/);
  assert.match(leftover.fix, /npm run solution -- analyse --apply/);
});

test('the doctor reads the compiled default branch workflow, not a local solution or a token variable name', () => {
  const compiled = readFileSync(join(ROOT, 'solutions', 'assign', 'files', analystLock), 'utf8');
  const collect = (lock, files = [analystLock]) => {
    const calls = [];
    const facts = collectFacts(createGh(fakeGh([
      authOk, repoOk, [/^api user/, ok({ login: 'ada' })],
      [/^api .*\/repos\/ada\/demo$/, ok({ owner: { type: 'Organization' } })],
      [/git\/trees/, ok({ tree: files.map((path) => ({ type: 'blob', path })) })],
      [/contents\/\.github\/workflows\/issue-analyst\.lock\.yml$/, ok(lock)],
    ], calls)), { repo: 'ada/demo' });
    return { facts, calls };
  };
  const { facts: defaults } = collect(compiled);
  assert.equal(defaults.ownerType, 'Organization');
  assert.deepEqual(defaults.workflowAuth, { builtIn: true, assigns: false });
  for (const secrets of [null, []]) {
    const auth = evaluate({ ...defaults, secrets }).checks.find((check) => check.id === 'analyst-auth');
    assert.equal(auth.status, 'ok', auth.detail);
  }
  assert.equal(collect('# gh-aw-manifest: {"secrets":["GITHUB_TOKEN"]}\n  copilot-requests: write\n  GH_AW_ASSIGN_TO_AGENT_TOKEN: x\n').facts.workflowAuth.assigns, true);
  assert.deepEqual(collect('# gh-aw-manifest: {"secrets":["COPILOT_GITHUB_TOKEN","GITHUB_TOKEN"]}\n').facts.workflowAuth, { builtIn: false, assigns: false });
  const { facts: unknown } = collect('no manifest');
  assert.match(unknown.errors.workflowAuth, /manifest/);
  assert.equal(statusById(evaluate(unknown))['analyst-auth'], 'warn');
  const none = collect(compiled, ['.github/workflows/ci.yml']);
  assert.equal(none.facts.workflowAuth, null);
  assert.ok(!none.calls.some(({ args }) => args.join(' ').includes('/contents/') || args.join(' ').includes('/actions/secrets')));
});

test('the doctor reports a plan limit clearly and never fails on what it cannot read', () => {
  const limited = evaluate(healthy({ branchRules: null, errors: { branchRules: 'gh: Upgrade to GitHub Pro or make this repository public (HTTP 403)' } }));
  assert.equal(statusById(limited).ruleset, 'warn');
  assert.match(limited.checks.find((c) => c.id === 'ruleset').detail, /plan does not include/);
  const signedOut = evaluate({ auth: { ok: false }, errors: {} });
  assert.equal(statusById(signedOut)['gh-auth'], 'fail');
  assert.equal(statusById(signedOut).pages, 'warn');
  assert.equal(statusById(evaluate(healthy()))['code-quality'], 'info');
});

test('the doctor reads the Code Quality and AI Scan settings', () => {
  const unavailable = checkOf({ codeQuality: { available: false } }, 'code-quality');
  assert.equal(unavailable.availability, 'repository');
  assert.match(unavailable.fix, /organization or enterprise Code Quality settings/);
  assert.equal(checkOf({ codeQuality: { state: 'not-configured' } }, 'code-quality').status, 'info');
  const quality = checkOf({ codeQuality: { state: 'configured', languages: ['javascript-typescript'], ai_findings_option: 'on_push' } }, 'code-quality');
  assert.equal(quality.status, 'ok');
  assert.match(quality.detail, /javascript-typescript.*AI findings on/);
  assert.match(checkOf({ aiScan: { available: false } }, 'ai-scan').detail, /Not available/);
  assert.equal(checkOf({ aiScan: { repository_scan: 'disabled' } }, 'ai-scan').status, 'info');
  const scan = checkOf({ aiScan: { repository_scan: 'enabled', scheduled_repository_scan: 'enabled' } }, 'ai-scan');
  assert.equal(scan.status, 'ok');
  assert.match(scan.detail, /weekly scan on/);
  assert.match(checkOf({ errors: { aiScan: 'gh: Forbidden (HTTP 403)' } }, 'ai-scan').detail, /Could not check: gh: Forbidden/);
});

test('Code Quality is skipped for personal repositories, not for unreadable organization settings', () => {
  const collect = (ownerType, response) => {
    const calls = [];
    const facts = collectFacts(createGh(fakeGh([
      authOk, repoOk, [/^api user/, ok({ login: 'ada' })],
      [/^api .*\/repos\/ada\/demo$/, ok({ owner: { type: ownerType } })],
      [/code-quality\/setup$/, response],
    ], calls)));
    return {
      check: checkOf({ ownerType: facts.ownerType, codeQuality: facts.codeQuality, errors: facts.errors }, 'code-quality'),
      requested: calls.some(({ args }) => args.at(-1).endsWith('/code-quality/setup')),
    };
  };
  const personal = collect('User', fail('gh: Code quality is not available for this repository. (HTTP 404)'));
  assert.equal(personal.requested, false);
  assert.equal(personal.check.availability, 'not-applicable');
  assert.equal(personal.check.status, 'info');
  assert.match(personal.check.detail, /requires an organization-owned repository/);
  assert.equal(personal.check.fix, undefined);

  for (const failure of ['Forbidden (HTTP 403)', 'Not Found (HTTP 404)']) {
    const organization = collect('Organization', fail(`gh: ${failure}`));
    assert.equal(organization.requested, true);
    assert.equal(organization.check.availability, undefined);
    assert.equal(organization.check.status, 'warn');
    assert.ok(organization.check.detail.includes(failure));
  }
});

test('collectFacts only reads, and records a failed request instead of throwing', () => {
  const calls = [];
  const gh = createGh(fakeGh([
    authOk,
    [/^api user/, ok({ login: 'ada' })],
    repoOk,
    [/^api .*\/pages/, fail('gh: Not Found (HTTP 404)')],
    [/^api .*rules\/branches/, fail('gh: Upgrade to GitHub Pro or make this repository public (HTTP 403)')],
    [/^api .*actions\/permissions/, ok({ enabled: true })],
    [/^api .*actions\/secrets/, ok({ secrets: [{ name: 'COPILOT_GITHUB_TOKEN' }] })],
    [/^api .*git\/trees/, ok({ tree: [{ type: 'blob', path: '.github/workflows/ci.yml' }, { type: 'blob', path: analystLock }] })],
    [/contents\/\.github\/workflows\/issue-analyst\.lock\.yml$/, ok('# gh-aw-manifest: {"secrets":["COPILOT_GITHUB_TOKEN"]}\n')],
    [/^api graphql/, ok({ data: { repository: { suggestedActors: { nodes: [{ login: 'Copilot' }] } } } })],
    [/^api .*automations/, ok({ automations: [] })],
    [/^api .*code-scanning\/ai-scan/, ok({ pr_scan: 'disabled', repository_scan: 'enabled', scheduled_repository_scan: 'disabled' })],
    [/^api .*code-quality\/setup/, fail('gh: Code quality is not available for this repository. (HTTP 404)')],
    [/^api .*code-scanning/, ok({ state: 'not-configured' })],
    [/^api .*vulnerability-alerts/, fail('gh: Not Found (HTTP 404)')],
    [/^label list/, ok([{ name: 'agent:ready' }])],
    [/^api repos\/ada\/demo$|^api -X GET -H Accept: application\/vnd.github\+json \/repos\/ada\/demo$/, ok({})],
  ], calls));
  const facts = collectFacts(gh, { repo: 'ada/demo' });
  assert.deepEqual(facts.pages, { exists: false });
  assert.equal(facts.branchRules, null);
  assert.match(facts.errors.branchRules, /Upgrade to GitHub Pro/);
  assert.equal(facts.copilotAssignable, true);
  assert.deepEqual(facts.workflowAuth, { builtIn: false, assigns: false });
  assert.deepEqual(facts.secrets, ['COPILOT_GITHUB_TOKEN']);
  assert.equal(facts.vulnerabilityAlerts, false);
  assert.deepEqual(facts.codeQuality, { available: false });
  assert.equal(facts.aiScan.repository_scan, 'enabled');
  assert.ok(calls.every(({ args }) => !args.includes('POST') && !args.includes('PUT') && !args.includes('DELETE') && !['create', 'edit', 'close'].includes(args[1])));
  assert.equal(writes(calls).filter(({ args }) => args.includes('-X') && !args.includes('GET')).length, 0);
});

test('collectFacts reads automation group membership, and still lists automations where membership answers 404', () => {
  const collect = (membership) => {
    const calls = [];
    const facts = collectFacts(createGh(fakeGh([
      authOk, repoOk, [/^api user/, ok({ login: 'ada' })],
      [/is_tag_membership_included/, membership],
      [/automations\?per_page=100&page=1$/, ok({ automations: [{ name: 'Weekly factory report', type: 'shared' }], total_count: 1 })],
      [/automation-tags\?per_page/, ok({ tags: [{ id: 'g1', name: GROUP_NAME }], total_count: 1 })],
    ], calls)), { repo: 'ada/demo' });
    return { facts, calls };
  };
  const grouped = collect(ok({ automations: [{ name: 'Weekly factory report', type: 'shared', tag_ids: ['g1'] }], total_count: 1 }));
  assert.deepEqual(grouped.facts.automations[0].tag_ids, ['g1']);
  assert.equal(grouped.facts.automationGroups[0].name, GROUP_NAME);
  const flat = collect(fail('gh: Not Found (HTTP 404)'));
  assert.equal(flat.facts.automations.length, 1);
  assert.equal(flat.facts.automationGroups, null, 'without membership the group cannot be checked');
  assert.ok(!flat.calls.some(({ args }) => args.join(' ').includes('automation-tags')));
  assert.ok([...grouped.calls, ...flat.calls].every(({ args }) => !args.includes('-X') || args.includes('GET')));
});

/* The weekly report automation */

test('the automation snapshot matches definitions.mjs and the dry run saves only the weekly report', () => {
  assert.doesNotThrow(() => runSnapshotCheck(['--check'], { log: silent }));
  const plan = runApply([], { log: silent });
  assert.equal(plan.action, 'dry-run');
  assert.deepEqual(plan.problems, []);
  assert.deepEqual(plan.payloads.map((p) => p.name), ['Weekly factory report']);
  assert.ok(plan.payloads[0].prompt.includes('<!-- sdlc:factory-report -->'), 'the marker is in the prompt');
  assert.deepEqual(Object.keys(plan.payloads[0].triggers), ['interval']);
  assert.throws(() => runApply(['--with-report'], { log: silent }), /Unknown option: --with-report/);
});

test('apply explains a missing automations API before it writes anything', () => {
  const calls = [];
  const runner = fakeGh([
    authOk,
    [/^repo view/, ok({ nameWithOwner: 'ada/demo', visibility: 'PUBLIC', defaultBranchRef: { name: 'main' }, url: 'u' })],
    [/automations\?per_page/, fail('gh: Not Found (HTTP 404)')],
  ], calls);
  assert.throws(() => runApply(['--apply', '--repo', 'ada/demo'], { runner, log: silent }), /not available in ada\/demo.*private copy/);
  assert.ok(calls.some(({ args }) => args.join(' ').includes('/automations?')), 'a public repository is not refused before the API answers');
  assert.equal(writes(calls).filter(({ args }) => !args.includes('GET')).length, 0);
});

test('apply saves the shared weekly report and replaces your personal copy, and stops if the schedule trigger is gone', () => {
  const calls = [];
  const personal = { id: 'personal', name: 'Weekly factory report', type: 'personal' };
  let saved;
  const handlers = (triggers) => [
    authOk, repoOk,
    [/automations\?per_page/, ok([personal])],
    [/available-triggers/, ok(triggers)],
    [/^label create/, ok('')],
    [/automation-tags\?per_page/, ok([{ id: 'group', name: GROUP_NAME }])],
    [/^api -X POST .*\/automations /, (_, body) => {
      saved = { ...JSON.parse(body), id: 'report', tag_ids: ['group'] };
      return ok(saved);
    }],
    [/^api -X GET .*\/automations\/report\?/, () => ok(saved)],
    [/^api -X PATCH .*\/automations\/report /, (_, body) => ok(Object.assign(saved, JSON.parse(body)))],
    [/^api -X DELETE .*\/automations\/personal/, ok('')],
  ];
  runApply(['--apply'], { runner: fakeGh(handlers([{ id: 'interval' }]), calls), log: silent });
  assert.deepEqual(saved, { ...buildReportPayload(), id: 'report', tag_ids: ['group'] });
  assert.ok(calls.some(({ args }) => args.includes('DELETE') && args.join(' ').includes('/automations/personal')));
  calls.length = 0;
  assert.throws(() => runApply(['--apply'], { runner: fakeGh(handlers([{ id: 'issue_opened' }]), calls), log: silent }), /interval trigger/);
  assert.ok(calls.every(({ args }) => args[0] !== 'label' && (args[0] !== 'api' || args.includes('GET'))));
});

test('the weekly report uses Copilot Fusion ("model": "auto") unless --model pins another model', () => {
  const model = (argv) => runApply(argv, { log: silent }).payloads[0].model;
  assert.equal(model([]), 'auto');
  assert.equal(model(['--model', 'Fusion']), 'auto', '"fusion" is a picker name, saved as auto');
  assert.equal(model(['--model', 'gpt-6-sol']), 'gpt-6-sol');

  const payload = buildReportPayload({ enabled: false });
  assert.deepEqual(verifySaved({ ...payload, model: 'gpt-5.4' }, payload), ['model differs']);
  const drift = (live) => driftReport([live]).items.find((item) => item.name === payload.name);
  assert.equal(drift(payload).status, 'in-sync');
  const { model: _removed, ...noModel } = payload;
  assert.match(drift(noModel).differences.join(), /no model, definitions\.mjs uses model auto \(Copilot Fusion\)/);
});

test('drift detects a moved weekly report even when cadence is unchanged', () => {
  const report = buildReportPayload();
  const result = () => driftReport([report]).items.find((item) => item.name === report.name);
  assert.equal(result().status, 'in-sync');
  Object.assign(report.triggers.interval, { day_of_week: 2, hour_utc: 0, minute_utc: 15 });
  const moved = result();
  assert.equal(moved.status, 'drift');
  for (const field of ['day_of_week', 'hour_utc', 'minute_utc']) {
    assert.ok(moved.differences.some((line) => line.includes(field)));
  }
});
