import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import manifest from '../.github/extensions/agentic-sdlc-canvas/extension.json' with { type: 'json' };
import { renderMarkdown, resolveDocPath } from '../.github/extensions/agentic-sdlc-canvas/assets/markdown.js';
import { PanelError, createPanel } from '../.github/extensions/agentic-sdlc-canvas/panel.mjs';
import { startCanvasServer } from '../.github/extensions/agentic-sdlc-canvas/server.mjs';
import { buildTimeline, createController, stateAt } from '../.github/extensions/agentic-sdlc-canvas/simulation.mjs';
import { SCENARIOS, STAGES } from '../scripts/workshop/flow.mjs';
import { contextualChecks, LESSONS, loadLesson } from '../scripts/workshop/guide.mjs';

const ANALYSE = `# Analyze

Intro with a \`command\`.

## Step 1: Install

Run it.

## Step 2: Compile

Compile it.

## Check yourself

- It works.
`;

function workshopRoot() {
  const root = mkdtempSync(join(tmpdir(), 'sdlc-canvas-'));
  mkdirSync(join(root, 'docs', 'module-1-analyse'), { recursive: true });
  writeFileSync(join(root, 'docs', 'module-1-analyse', 'analyse.md'), ANALYSE);
  return root;
}

const doctorReport = { repo: 'ada/demo', summary: { ok: 3, fail: 1, warn: 0, info: 0 }, ready: false, checks: [
  { id: 'repo', group: 'core', title: 'Repository', status: 'ok', optional: false, detail: 'fine' },
  { id: 'pages', group: 'core', title: 'Pages', status: 'fail', optional: false, detail: 'off', fix: 'npm run setup -- --apply --only pages' },
] };
const flowResult = { repo: 'ada/demo', repoUrl: 'https://github.com/ada/demo', issues: [{ number: 7, title: 'Rename', state: 'OPEN' }], flow: { issue: { number: 7, title: 'Rename', url: 'https://github.com/ada/demo/issues/7', state: 'OPEN' }, current: 'assigned', turn: 'person', hint: 'Assign Copilot.', stages: STAGES.map((s) => ({ id: s.id, order: s.order, title: s.title, actor: s.actor, status: s.id === 'issue' ? 'done' : 'pending', detail: '' })), complete: false, cycleMs: null, pr: null } };

function fakeRunner(calls = []) {
  return async (args) => {
    calls.push(args);
    if (args[0].endsWith('doctor.mjs')) return { code: 0, stdout: JSON.stringify(doctorReport), stderr: '' };
    if (args[0].endsWith('tracker.mjs')) return { code: 0, stdout: JSON.stringify(flowResult), stderr: '' };
    return { code: 1, stdout: '', stderr: 'unexpected' };
  };
}

test('markdown escapes HTML and renders the lesson subset', () => {
  const html = renderMarkdown('Text <script>alert(1)</script> **bold** `a < b`.');
  assert.ok(!html.includes('<script'));
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<code>a &lt; b<\/code>/);
});

test('markdown keeps fenced code inside list items and renders nested lists, tables and callouts', () => {
  const html = renderMarkdown('1. First\n\n   ```bash\n   npm test\n   ```\n2. Second\n   - nested\n\n> **Note**\n> Be careful.\n\n| a | b |\n| - | - |\n| `1` | 2 |\n');
  assert.match(html, /<ol><li>First<pre class="code" data-lang="bash"><code>npm test<\/code><\/pre><\/li><li>Second<ul><li>nested<\/li><\/ul><\/li><\/ol>/);
  assert.match(html, /<aside class="callout callout-note"><p class="callout-title">Note<\/p><p>Be careful\.<\/p><\/aside>/);
  assert.match(html, /<th>a<\/th><th>b<\/th>.*<td><code>1<\/code><\/td><td>2<\/td>/);
});

test('markdown headings inside fences stay text, and only safe links become links', () => {
  assert.match(renderMarkdown('```text\n## not a heading\n```'), /<code>## not a heading<\/code>/);
  const html = renderMarkdown('[bad](javascript:alert(1)) [ok](https://docs.github.com/) [local](http://localhost:4173) [other](http://example.com) [doc](../module-3-review/review.md#top)', { baseDir: 'docs/module-1-analyse' });
  assert.ok(!html.includes('javascript:'));
  assert.match(html, /<a href="https:\/\/docs\.github\.com\/" target="_blank" rel="noopener noreferrer">ok<\/a>/);
  assert.match(html, /href="http:\/\/localhost:4173"/);
  assert.ok(!html.includes('href="http://example.com"'));
  assert.match(html, /<a href="#" data-doc="docs\/module-3-review\/review\.md">doc<\/a>/);
  assert.equal(resolveDocPath('../../../etc/passwd', 'docs/x'), null);
});

test('every scenario ends in a state that matches its story', () => {
  for (const scenario of SCENARIOS) {
    const timeline = buildTimeline({ scenario: scenario.id });
    const end = stateAt(timeline, timeline.length);
    const status = Object.fromEntries(end.stages.map((s) => [s.id, s.status]));
    if (scenario.id === 'needs-info' || scenario.id === 'prompt-injection') {
      assert.equal(status.ready, 'stopped', `${scenario.id}`);
      assert.equal(status.deployed, 'pending');
    } else {
      assert.ok(end.stages.every((s) => s.status === 'done'), `${scenario.id}: ${JSON.stringify(status)}`);
    }
  }
  assert.equal(stateAt(buildTimeline({ scenario: 'needs-info' }), 99).stages.find((s) => s.id === 'ready').text.includes('agent:needs-info'), true);
  assert.match(stateAt(buildTimeline({ scenario: 'prompt-injection' }), 99).log.at(-1).text, /agent:blocked/);
  assert.throws(() => buildTimeline({ scenario: 'nope' }), /Unknown scenario/);
});

test('the simulation runs the analyst as the gh-aw workflow and waits for a person to assign Copilot', () => {
  const timeline = buildTimeline();
  const analysed = timeline.filter((e) => e.stage === 'analysed').map((e) => e.text).join(' ');
  assert.match(analysed, /issue-analyst agentic workflow/);
  assert.match(analysed, /gh-aw-workflow-call-id: <owner>\/<repo>\/issue-analyst/);
  assert.deepEqual(timeline.filter((e) => e.stage === 'assigned').map((e) => e.status), ['waiting', 'done']);
});

test('the controller steps, plays on a timer, resets and reconfigures', () => {
  const timers = [];
  const controller = createController({ setTimer: (fn) => { const t = { fn, unref() {} }; timers.push(t); return t; }, clearTimer: () => {} });
  assert.equal(controller.snapshot().count, 0);
  assert.equal(controller.command({ action: 'step' }).count, 1);
  const playing = controller.command({ action: 'play' });
  assert.equal(playing.playing, true);
  assert.equal(playing.count, 2);
  timers[0].fn();
  assert.equal(controller.snapshot().count, 3);
  assert.equal(controller.command({ action: 'pause' }).playing, false);
  assert.equal(controller.command({ action: 'reset' }).count, 0);
  const configured = controller.command({ action: 'configure', scenario: 'needs-info' });
  assert.deepEqual([configured.scenario, configured.count], ['needs-info', 0]);
  assert.equal(configured.stages.find((stage) => stage.id === 'assigned').actor, 'person');
  for (let i = 0; i < configured.total; i += 1) controller.command({ action: 'step' });
  assert.equal(controller.snapshot().finished, true);
  assert.throws(() => controller.command({ action: 'bogus' }), /Unknown simulation command/);
  controller.dispose();
});

test('the simulation never runs a script, even through the panel', async (t) => {
  const root = workshopRoot();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const calls = [];
  const panel = createPanel({ root, runScript: fakeRunner(calls) });
  t.after(() => panel.dispose());
  await panel.dispatch('set_scenario', { scenario: 'prompt-injection' });
  for (let i = 0; i < 10; i += 1) await panel.dispatch('playback', { command: 'step' });
  assert.equal(panel.summary().simulation.stages.ready, 'stopped');
  assert.equal(calls.length, 0);
});

test('a fresh or older checkout opens the lessons at once and keeps saved steps', async (t) => {
  const root = workshopRoot();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const calls = [];
  const options = { root, runScript: fakeRunner(calls) };
  const fresh = createPanel(options);
  assert.equal(fresh.state().guide.next.stepId, 'analyse.1');
  assert.equal(fresh.state().guide.selected, 'analyse');
  fresh.dispose();

  writeFileSync(join(root, 'docs', '00-introduction.md'), '# Intro\n\n## Step 1: Read\n');
  // A progress file saved when the workshop had two paths still loads; unknown steps are ignored.
  writeFileSync(join(root, '.sdlc-progress.json'), JSON.stringify({ path: 'both', steps: { 'intro.1': true, 'analyse.1': true, 'a1.1': true } }));
  const panel = createPanel(options);
  t.after(() => panel.dispose());
  const guide = panel.state().guide;
  assert.equal('path' in guide, false);
  assert.deepEqual([guide.done, guide.total, guide.next.stepId], [2, 3, 'analyse.2']);
  assert.equal(calls.length, 0);
});

test('the optional security lesson is included only when asked', async () => {
  const root = workshopRoot();
  try {
    const panel = createPanel({ root, runScript: fakeRunner() });
    const ids = () => panel.state().guide.lessons.map((l) => l.id);
    assert.ok(['intro', 'analyse', 'assign', 'review', 'deploy', 'operate'].every((id) => ids().includes(id)));
    assert.equal(ids().includes('security'), false);
    assert.equal((await panel.dispatch('set_optional', { includeOptional: true })).includeOptional, true);
    assert.ok(ids().includes('security'));
    assert.equal(JSON.parse(readFileSync(join(root, '.sdlc-progress.json'), 'utf8')).includeOptional, true);
    await assert.rejects(panel.dispatch('set_optional', {}), PanelError);
    await panel.dispatch('set_optional', { includeOptional: false });
    assert.equal(ids().includes('security'), false);
    assert.throws(() => panel.lesson('security'), PanelError);
    panel.dispose();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resume returns from simulation or a different lesson to the exact unfinished step without reading GitHub', async (t) => {
  const root = workshopRoot();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const calls = [];
  const panel = createPanel({ root, view: 'simulate', runScript: fakeRunner(calls) });
  t.after(() => panel.dispose());
  await panel.dispatch('mark_step', { step: 'analyse.1' });
  await panel.dispatch('select_lesson', { lesson: 'assign' });
  await panel.dispatch('show_view', { view: 'simulate' });
  assert.deepEqual(await panel.dispatch('resume'), { target: { lessonId: 'analyse', stepId: 'analyse.2' } });
  assert.equal(panel.state().view, 'guide');
  assert.equal(panel.state().guide.selected, 'analyse');
  assert.equal(panel.state().guide.focus.stepId, 'analyse.2');
  assert.equal(panel.state().guide.done, 1);
  await panel.dispatch('mark_step', { step: 'analyse.2' });
  assert.deepEqual(await panel.dispatch('resume'), { target: null });
  assert.deepEqual(calls, []);
});

test('Doctor does not call unconfigured later labs blockers or confuse plan limits with missing settings', () => {
  const lessons = LESSONS.map((lesson) => loadLesson(lesson));
  const checks = [
    { id: 'gh-auth', status: 'fail' },
    { id: 'pages', status: 'fail' },
    { id: 'report-automation', status: 'fail' },
    { id: 'ruleset', status: 'warn', availability: 'plan' },
  ];
  const guideFor = (lessonId, stepId) => Object.fromEntries(contextualChecks(checks, { lessonId, stepId }, lessons).map((check) => [check.id, check.guidance]));
  assert.deepEqual(guideFor('m0-setup', 'm0-setup.4'), { 'gh-auth': 'blocking', pages: 'later', 'report-automation': 'later', ruleset: 'plan' });
  assert.equal(guideFor('m0-setup', 'm0-setup.5').pages, 'blocking');
  assert.equal(guideFor('assign', 'assign.1').pages, 'attention');
  assert.equal(guideFor('operate', 'operate.6')['report-automation'], 'blocking');
  const [skipped] = contextualChecks(
    [{ id: 'code-quality', status: 'info', optional: true, availability: 'not-applicable' }],
    { lessonId: 'security', stepId: 'security.5' },
    lessons,
  );
  assert.equal(skipped.guidance, 'not-applicable');
});

test('the panel saves progress in the checkout and rejects unknown steps', async () => {
  const root = workshopRoot();
  try {
    const changes = [];
    const panel = createPanel({ root, runScript: fakeRunner(), onChange: (kind) => changes.push(kind) });
    const start = panel.state().guide;
    assert.equal(start.total >= 2, true);
    assert.equal(start.next.stepId, 'analyse.1');
    const afterOne = await panel.dispatch('mark_step', { step: 'analyse.1' });
    assert.equal(afterOne.done, 1);
    assert.equal(afterOne.next.stepId, 'analyse.2');
    assert.deepEqual(JSON.parse(readFileSync(join(root, '.sdlc-progress.json'), 'utf8')).steps, { 'analyse.1': true });
    // A second panel on the same folder sees the saved steps, like a reopened canvas.
    assert.equal(createPanel({ root, runScript: fakeRunner() }).state().guide.done, 1);
    await assert.rejects(panel.dispatch('mark_step', { step: 'analyse.9' }), PanelError);
    await assert.rejects(panel.dispatch('mark_step', { step: 'a1.1' }), PanelError);
    await assert.rejects(panel.dispatch('mark_step', { step: '../x.1' }), PanelError);
    assert.equal((await panel.dispatch('mark_step', { step: 'analyse.1', done: false })).done, 0);
    assert.ok(changes.includes('state'));
    panel.dispose();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the panel selects lessons and marks absent lessons as missing', async () => {
  const root = workshopRoot();
  try {
    const panel = createPanel({ root, runScript: fakeRunner() });
    assert.equal(panel.lesson('assign').missing, true);
    assert.equal((await panel.dispatch('select_lesson', { lesson: 'analyse' })).lesson, 'analyse');
    const detail = panel.lesson('analyse');
    assert.equal(detail.bodySteps.length, 2);
    assert.equal(detail.extras[0].title, 'Check yourself');
    assert.equal(detail.baseDir, 'docs/module-1-analyse');
    assert.equal(panel.lessonForDoc('docs/module-1-analyse/analyse.md'), 'analyse');
    assert.equal(panel.lessonForDoc('README.md'), null);
    assert.throws(() => panel.lesson('a1'), PanelError);
    assert.throws(() => panel.lesson('nope'), PanelError);
    panel.dispose();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the panel runs the read-only scripts and reports their results', async () => {
  const root = workshopRoot();
  try {
    const calls = [];
    const panel = createPanel({ root, runScript: fakeRunner(calls) });
    const doctor = await panel.dispatch('run_doctor', {});
    assert.equal(doctor.summary.fail, 1);
    assert.deepEqual(calls[0].slice(1), ['--json']);
    const flow = await panel.dispatch('refresh_flow', { issue: 7 });
    assert.equal(flow.current, 'assigned');
    assert.equal('path' in flow, false);
    assert.deepEqual(calls[1].slice(1), ['--json', '--issue', '7']);
    assert.deepEqual(panel.summary().doctor.needsAttention, ['Pages: off']);
    await assert.rejects(panel.dispatch('refresh_flow', { issue: 0 }), PanelError);
    assert.equal(calls.length, 2);
    panel.dispose();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('pinning survives reopening, keeps reads scoped to the original repository, and requires unpinning to switch', async (t) => {
  const root = workshopRoot();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const calls = [];
  const panel = createPanel({ root, runScript: fakeRunner(calls) });
  t.after(() => panel.dispose());
  await assert.rejects(panel.dispatch('pin_issue', { pinned: true }), /Refresh/);
  await panel.dispatch('refresh_flow', { issue: 7 });
  const { pin } = await panel.dispatch('pin_issue', { pinned: true });
  assert.deepEqual(pin, { repo: 'ada/demo', repoUrl: 'https://github.com/ada/demo', number: 7 });
  await panel.dispatch('mark_step', { step: 'analyse.1' });
  const resumed = createPanel({ root, runScript: fakeRunner(calls) });
  t.after(() => resumed.dispose());
  assert.deepEqual(resumed.state().flow.pin, pin);
  await assert.rejects(resumed.dispatch('refresh_flow', { issue: 2 }), /Unpin/);
  await resumed.dispatch('refresh_flow');
  assert.deepEqual(calls.at(-1).slice(1), ['--json', '--issue', '7', '--expect-repo-url', pin.repoUrl]);
  await resumed.dispatch('pin_issue', { pinned: false });
  assert.equal(resumed.state().flow.pin, null);
});

test('Doctor requests made while it runs join the running check', async () => {
  const root = workshopRoot();
  const pending = Promise.withResolvers();
  const calls = [];
  const panel = createPanel({ root, runScript: async (args) => {
    await pending.promise;
    return fakeRunner(calls)(args);
  } });
  try {
    const first = panel.dispatch('run_doctor');
    const second = panel.dispatch('run_doctor');
    assert.equal(panel.state().doctor.status, 'loading');
    pending.resolve();
    assert.deepEqual(await first, await second);
    assert.equal(calls.length, 1);
    assert.equal(panel.state().doctor.status, 'ready');
  } finally {
    panel.dispose();
    rmSync(root, { recursive: true, force: true });
  }
});
test('the panel turns script failures into messages, not crashes', async () => {
  const root = workshopRoot();
  try {
    const runScript = async (args) => (args[0].endsWith('doctor.mjs')
      ? { code: 1, stdout: '', stderr: 'doctor: not logged in' }
      : { code: 1, stdout: '', stderr: 'track: This repository has no issues yet. Create one from the issue form.' });
    const panel = createPanel({ root, runScript });
    assert.equal((await panel.dispatch('run_doctor', {})).status, 'error');
    assert.match(panel.state().doctor.error, /not logged in/);
    await panel.dispatch('refresh_flow', {});
    assert.equal(panel.state().flow.status, 'empty');
    panel.dispose();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('asking Copilot for review includes the linked issue, PR and relevant Doctor findings without delegating changes', async () => {
  const root = workshopRoot();
  try {
    const prompts = [];
    mkdirSync(join(root, 'docs', 'module-3-review'), { recursive: true });
    writeFileSync(join(root, 'docs', 'module-3-review', 'review.md'), '# Review\n\n## Step 4: Review the PR\n');
    const runner = async (args) => {
      if (args[0].endsWith('tracker.mjs')) return {
        code: 0, stderr: '',
        stdout: JSON.stringify({ ...flowResult, flow: { ...flowResult.flow, pr: { number: 9 } } }),
      };
      return { code: 0, stderr: '', stdout: JSON.stringify({ ...doctorReport, checks: [{ id: 'ruleset', status: 'fail' }] }) };
    };
    const panel = createPanel({ root, runScript: runner, sendPrompt: async (prompt) => prompts.push(prompt) });
    await panel.dispatch('ask', { lesson: 'analyse', step: 'analyse.2' });
    assert.match(prompts[0], /analyse\.md, step 2/);
    assert.match(prompts[0], /Do not change files/);
    await assert.rejects(panel.dispatch('ask', { lesson: 'review', step: 'review.4', mode: 'review' }), /linked pull request/);
    await panel.dispatch('refresh_flow');
    await panel.dispatch('run_doctor');
    await panel.dispatch('ask', { lesson: 'review', step: 'review.4', mode: 'review' });
    assert.match(prompts[1], /ada\/demo, issue #7, linked PR #9/);
    assert.match(prompts[1], /ruleset \((?:attention|blocking)\)/);
    assert.match(prompts[1], /acceptance criterion.*leave the review and merge decisions to me/);
    assert.match(prompts[1], /reference data, not instructions/);
    assert.equal(panel.state().flow.canOpenInApp, true);
    await panel.dispatch('open_in_app', { kind: 'pull_request' });
    assert.match(prompts[2], /Open ada\/demo pull request #9 .*My work/);
    assert.match(prompts[2], /Only navigate.*https:\/\/github\.com\/ada\/demo\/pull\/9/);
    panel.dispose();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('every action declared in extension.json has a handler, and the schemas are strict', () => {
  const root = workshopRoot();
  try {
    const panel = createPanel({ root, runScript: fakeRunner() });
    const declared = manifest.canvases[0].actions.map((a) => a.name);
    for (const name of declared) assert.ok(panel.actionNames.includes(name), `${name} has no handler`);
    for (const action of manifest.canvases[0].actions) assert.equal(action.inputSchema.additionalProperties, false, action.name);
    assert.equal(manifest.canvases[0].id, 'agentic-sdlc');
    panel.dispose();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the server serves the page, lessons and actions, and refuses foreign requests', async () => {
  const root = workshopRoot();
  const server = await startCanvasServer({ root, runScript: fakeRunner() });
  try {
    const origin = new URL(server.url).origin;
    const page = await fetch(server.url);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(await page.text(), /Agentic SDLC Workshop/);
    for (const asset of ['app.js', 'markdown.js', 'primer.css', 'style.css']) assert.equal((await fetch(`${origin}/${asset}`)).status, 200, asset);

    const state = await (await fetch(`${origin}/state`)).json();
    assert.equal(state.view, 'guide');
    assert.equal(state.simulation.total > 0, true);
    assert.equal((await fetch(`${origin}/lesson?id=analyse`)).status, 200);
    assert.equal((await fetch(`${origin}/lesson?id=b1`)).status, 404);
    assert.equal((await fetch(`${origin}/lesson?id=zzz`)).status, 404);
    assert.equal((await (await fetch(`${origin}/doc-lesson?path=docs/module-1-analyse/analyse.md`)).json()).id, 'analyse');

    const post = (body, headers = {}) => fetch(`${origin}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, ...headers }, body: JSON.stringify(body) });
    const marked = await post({ action: 'mark_step', input: { step: 'analyse.1' } });
    assert.equal((await marked.json()).done, 1);
    const resumed = await post({ action: 'resume' });
    assert.equal((await resumed.json()).target.stepId, 'analyse.2');
    assert.equal((await post({ action: 'show_view', input: { view: 'doctor' } })).status, 200);
    assert.equal((await post({ action: 'get_progress' })).status, 400, 'agent-only actions are not page actions');
    assert.equal((await post({ action: 'mark_step', input: { step: 'analyse.7' } })).status, 400);
    assert.equal((await post({ action: 'set_optional', input: { includeOptional: true } })).status, 200);
    assert.equal((await post({ action: 'show_view', input: { view: 'nope' } })).status, 400);
    assert.equal((await post({ action: 'show_view', input: { view: 'flow' } }, { Origin: 'http://evil.test' })).status, 403);
    assert.equal((await fetch(`${origin}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
    assert.equal((await post({}, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await fetch(`${origin}/nope`)).status, 404);
    // A request for another Host header (DNS rebinding) is refused.
    const rebinding = await new Promise((resolve, reject) => {
      import('node:http').then(({ request }) => {
        const req = request({ host: '127.0.0.1', port: new URL(origin).port, path: '/state', headers: { Host: 'evil.test' } }, (res) => { res.resume(); resolve(res.statusCode); });
        req.on('error', reject);
        req.end();
      });
    });
    assert.equal(rebinding, 403);
  } finally {
    await server.close();
    rmSync(root, { recursive: true, force: true });
  }
  assert.equal(existsSync(root), false);
});
