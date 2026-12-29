import { renderMarkdown } from '/markdown.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['guide', 'doctor', 'flow', 'simulate'];
const CHECK_LABEL = { ok: 'OK', fail: 'Fix', warn: 'Look', info: 'Info' };
const CHECK_GUIDANCE = {
  blocking: ['danger', 'Blocks the next step', 'Blocking'],
  plan: ['attention', 'Unavailable on this plan', 'Plan limit'],
  unavailable: ['attention', 'Unavailable in this repository', 'Unavailable'],
  attention: ['attention', 'Check manually or when needed', 'Look'],
  later: ['accent', 'Expected later', 'Later'],
  ready: ['success', 'Ready', 'OK'],
  info: ['accent', 'Information', 'Info'],
  'not-applicable': ['secondary', 'Not applicable', 'Skipped'],
};
const TURNS = { person: 'Your turn', reviewer: 'Waiting for a reviewer', agent: 'Waiting for the issue analyst', copilot: 'Waiting for Copilot', ci: 'Waiting for GitHub Actions' };
const MARKS = { done: '\u2713', active: '\u25CF', running: '\u25CF', waiting: '\u2026', failed: '\u2715', stopped: '\u25A0', skipped: '\u2013' };
// Primer Label variants for check and stage statuses.
const TONES = {
  ok: 'success', done: 'success',
  fail: 'danger', failed: 'danger', stopped: 'danger',
  warn: 'attention', waiting: 'attention', running: 'accent', active: 'accent',
};
const FLOW_REFRESH_MS = 30000;

let state = null;
let sim = null;
let lesson = null;
let loadingLesson = null;
let lastView = null;
let lastFocusSequence = 0;
let flowTimer = null;
let toastTimer = null;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child !== undefined && child !== null && child !== false) node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

const label = (tone, text) => el('span', { class: `Label Label--${tone}`, text });

function toast(message) {
  const node = $('toast');
  $('toast-text').textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 5000);
}

async function action(name, input = {}) {
  let response;
  try {
    response = await fetch('/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: name, input }) });
  } catch {
    toast('The canvas lost its connection. Reopen it from Copilot.');
    throw new Error('offline');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    toast(data.error || 'Something went wrong.');
    throw new Error(data.error || 'failed');
  }
  return data;
}
const send = (name, input) => action(name, input).catch(() => {});

const timeText = (iso) => (iso ? new Date(iso).toLocaleString(document.documentElement.lang, { dateStyle: 'short', timeStyle: 'short' }) : '');
function durationText(ms) {
  if (!ms) return '';
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return `${Math.max(1, Math.round(ms / 1000))} s`;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Select and copy';
  }
  setTimeout(() => { button.textContent = 'Copy'; }, 1800);
}

function decorateCode(container) {
  for (const pre of container.querySelectorAll('pre.code')) {
    const button = el('button', { type: 'button', class: 'btn btn-sm copy', 'aria-label': 'Copy this code' }, 'Copy');
    button.addEventListener('click', () => copyText(pre.querySelector('code').textContent, button));
    pre.append(button);
  }
}

function markdown(source, baseDir) {
  const node = el('div', { class: 'md markdown-body' });
  node.innerHTML = renderMarkdown(source, { baseDir });
  decorateCode(node);
  return node;
}

function setProgress(node, value, max) {
  const percent = max > 0 ? Math.round((value / max) * 100) : 0;
  node.setAttribute('aria-valuemax', String(max));
  node.setAttribute('aria-valuenow', String(value));
  node.querySelector('.Progress-item').style.width = `${percent}%`;
}

const progressBar = (id, value, max, name) => {
  const node = el('span', { id, class: 'Progress', role: 'progressbar', 'aria-label': name, 'aria-valuemin': '0' }, el('span', { class: 'Progress-item' }));
  setProgress(node, value, max);
  return node;
};

/* Header and tabs */

function renderTop() {
  const guide = state.guide;
  setProgress($('overall'), guide.percent, 100);
  $('overall-text').textContent = `${guide.done} of ${guide.total} steps (${guide.percent}%)`;
  $('guide-next').textContent = nextStepText();
  $('guide-resume').disabled = !guide.next;
  $('sim-guide').disabled = !guide.next;
  for (const view of VIEWS) {
    const selected = state.view === view;
    $(`tab-${view}`).setAttribute('aria-selected', String(selected));
    $(`tab-${view}`).tabIndex = selected ? 0 : -1;
    $(`panel-${view}`).hidden = !selected;
  }
}

function nextStepText() {
  const { next, lessons, total } = state.guide;
  if (!next) return total ? 'Workshop steps complete.' : 'No workshop steps found.';
  const entry = lessons.find(({ id }) => id === next.lessonId);
  const step = entry?.steps.find(({ id }) => id === next.stepId);
  return step ? `Next: ${entry.title} / Step ${step.number}: ${step.title}` : 'Find the next unfinished step in Guide.';
}

function onViewShown() {
  if (state.view === lastView) return;
  window.scrollTo(0, 0);
  lastView = state.view;
  clearInterval(flowTimer);
  flowTimer = null;
  if (state.view === 'doctor' && state.doctor.status === 'idle') send('run_doctor', {});
  if (state.view === 'flow') {
    if (state.flow.status === 'idle') send('refresh_flow', {});
    flowTimer = setInterval(() => {
      if (document.visibilityState === 'visible') send('refresh_flow', {});
    }, FLOW_REFRESH_MS);
  }
}

/* Guide */

function buildOptionalToggle() {
  $('optional').addEventListener('change', (event) => send('set_optional', { includeOptional: event.target.checked }));
}
function renderSidebar() {
  const guide = state.guide;
  $('optional').checked = guide.includeOptional;
  const focused = document.activeElement?.dataset?.lesson;
  const list = $('lessons');
  list.replaceChildren();
  const item = (entry, count) => el('button', {
    type: 'button',
    class: 'SideNav-item',
    'data-lesson': entry.id,
    'data-complete': entry.complete === undefined ? undefined : String(entry.complete),
    'aria-current': String(guide.selected === entry.id),
    onclick: () => send('select_lesson', { lesson: entry.id }),
  }, el('span', { text: entry.title }), count ? el('span', { class: 'Counter', text: count }) : null);
  const group = (title, entries) => el('section', { class: 'module' }, el('h3', { text: title }),
    el('nav', { class: 'SideNav Box', 'aria-label': title }, entries));
  for (const module of guide.modules) {
    const items = guide.lessons.filter((entry) => entry.module === module.id);
    list.append(group(module.title, items.map((entry) => item(entry, entry.total ? `${entry.done}/${entry.total}` : ''))));
  }
  list.append(group('Reference', guide.support.map((entry) => item(entry, ''))));
  if (focused) list.querySelector(`[data-lesson="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

async function loadSelectedLesson() {
  const id = state.guide.selected;
  if (!id || id === loadingLesson?.id || lesson?.id === id) return;
  const request = { id };
  loadingLesson = request;
  try {
    const response = await fetch(`/lesson?id=${encodeURIComponent(id)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    if (loadingLesson === request && state.guide.selected === id) {
      lesson = data;
      buildLesson();
      if (!focusResumedStep()) window.scrollTo({ top: 0 });
    }
  } catch (error) {
    if (loadingLesson === request && state.guide.selected === id) $('lesson').replaceChildren(el('p', { class: 'flash flash-error', role: 'alert', text: `Could not load the lesson: ${error.message}` }));
  } finally {
    if (loadingLesson === request) loadingLesson = null;
  }
}

function focusResumedStep() {
  const resumeTarget = state.guide.focus;
  if (!resumeTarget || resumeTarget.lessonId !== lesson?.id || state.view !== 'guide') return false;
  if (resumeTarget.sequence === lastFocusSequence) return false;
  const details = document.querySelector(`#lesson details[data-step="${CSS.escape(resumeTarget.stepId)}"]`);
  if (!details) return false;
  lastFocusSequence = resumeTarget.sequence;
  details.open = true;
  details.querySelector('summary').focus({ preventScroll: true });
  details.scrollIntoView({ block: 'start' });
  return true;
}

const resumeWorkshop = () => send('resume', {});

const currentSummary = () => state.guide.lessons.find((item) => item.id === lesson?.id);

const doctorSignature = () => `${state.doctor.status}|${state.doctor.fetchedAt ?? ''}|${state.guide.next?.stepId ?? ''}`;

function checksBox() {
  const report = state.doctor.report;
  const forNext = lesson.id === state.guide.next?.lessonId;
  const byId = new Map((forNext ? state.doctor.guidance : report?.checks ?? []).map((check) => [check.id, check]));
  const wrap = el('section', { class: 'lesson-checks Box', 'aria-label': 'Checks for this lesson' });
  wrap.dataset.signature = doctorSignature();
  wrap.append(el('div', { class: 'Box-header' }, el('h3', { class: 'Box-title', text: 'Checks for this lesson' }), el('button', {
    type: 'button',
    class: 'btn btn-sm',
    disabled: state.doctor.status === 'loading',
    onclick: () => send('run_doctor', {}),
  }, state.doctor.status === 'loading' ? 'Checking' : report ? 'Run again' : 'Run the checks')));
  const body = el('div', { class: 'Box-body' });
  if (state.doctor.status === 'error') body.append(el('p', { class: 'flash flash-error', role: 'alert', text: state.doctor.error }));
  body.append(el('ul', {}, lesson.checks.map((id) => {
    const check = byId.get(id);
    const [tone, , mark] = CHECK_GUIDANCE[check?.guidance ?? check?.availability] ?? [TONES[check?.status] ?? 'secondary', null, CHECK_LABEL[check?.status]];
    return el('li', { title: check?.detail ?? 'Not checked yet' }, check ? label(tone, `${mark}: ${check.title}`) : label('secondary', `Not checked: ${id}`));
  })));
  const problem = forNext && lesson.checks.map((id) => byId.get(id)).find((check) => check && ['blocking', 'plan', 'unavailable'].includes(check.guidance));
  if (problem) body.append(el('p', { class: 'muted' }, `${problem.title}: ${problem.detail}`, problem.fix ? [' Fix: ', el('code', { text: problem.fix })] : null));
  wrap.append(body);
  return wrap;
}

function buildLesson() {
  const root = $('lesson');
  root.replaceChildren();
  const summary = currentSummary();
  const head = el('header', { class: 'lesson-head' }, el('h2', { id: 'lesson-title', tabindex: '-1', text: lesson.heading }));
  const meta = el('div', { class: 'lesson-meta' });
  if (lesson.minutes) meta.append(label('secondary', `${lesson.minutes} min`));
  if (lesson.optional) meta.append(label('accent', 'Optional'));
  if (lesson.bodySteps.length) {
    meta.append(progressBar('lesson-progress', summary?.done ?? 0, lesson.bodySteps.length, 'Lesson progress'), el('span', { id: 'lesson-count', class: 'muted' }));
  }
  head.append(meta);
  root.append(head);

  if (lesson.missing) root.append(el('p', { class: 'flash flash-error', role: 'alert', text: `The lesson file ${lesson.doc} is missing.` }));
  if (lesson.checks.length) root.append(checksBox());
  if (lesson.solution) {
    const command = `npm run solution -- ${lesson.solution}`;
    const button = el('button', { type: 'button', class: 'btn-link' }, 'Copy');
    button.addEventListener('click', () => copyText(command, button));
    root.append(el('p', { class: 'catch-up muted' }, 'Behind? See what the finished files would change:', el('code', { text: command }), button, 'Add --apply to copy them.'));
  }
  if (lesson.intro) root.append(el('div', { class: 'intro' }, markdown(lesson.intro, lesson.baseDir)));

  if (lesson.bodySteps.length) {
    const steps = el('div', { class: 'steps' });
    for (const step of lesson.bodySteps) {
      const done = Boolean(summary?.steps.find((s) => s.id === step.id)?.done);
      const box = el('input', { type: 'checkbox', 'data-step': step.id, 'aria-label': `Step ${step.number} done` });
      box.checked = done;
      const details = el('details', { class: 'Box step', 'data-done': String(done), 'data-step': step.id });
      details.open = !done;
      box.addEventListener('click', (event) => event.stopPropagation());
      box.addEventListener('change', () => {
        details.dataset.done = String(box.checked);
        details.open = !box.checked;
        send('mark_step', { step: step.id, done: box.checked });
      });
      details.append(
        el('summary', { class: 'Box-header', tabindex: '0' }, box, el('span', { class: 'step-title', text: `Step ${step.number}: ${step.title}` })),
        el('div', { class: 'Box-body' }, markdown(step.markdown, lesson.baseDir), el('div', { class: 'step-actions' }, el('button', {
          type: 'button',
          class: 'btn btn-sm',
          onclick: () => send('ask', { lesson: lesson.id, step: step.id }).then((result) => result && toast(result.message)),
        }, 'Ask Copilot about this step'), step.id === 'review.4' ? el('button', {
          id: 'ask-review',
          type: 'button',
          class: 'btn btn-sm',
          onclick: () => send('ask', { lesson: lesson.id, step: step.id, mode: 'review' }).then((result) => result && toast(result.message)),
        }, 'Compare the PR with the issue criteria') : null)),
      );
      steps.append(details);
    }
    root.append(steps);
  }
  for (const extra of lesson.extras) {
    root.append(el('details', { class: 'extra Box' }, el('summary', { class: 'Box-header', text: extra.title }), el('div', { class: 'Box-body' }, markdown(extra.markdown, lesson.baseDir))));
  }

  root.append(el('nav', { class: 'lesson-nav', 'aria-label': 'Lessons' },
    el('button', { type: 'button', id: 'lesson-prev', class: 'btn' }, '\u2190 Previous'),
    el('button', { type: 'button', id: 'lesson-next', class: 'btn btn-primary' }, 'Next \u2192')));
  syncLesson();
}

function syncLesson() {
  if (!lesson) return;
  // The open lesson can stay while its neighbors change, for example when the optional lesson is toggled.
  const order = [...state.guide.lessons, ...state.guide.support];
  const at = order.findIndex((item) => item.id === lesson.id);
  const go = (item) => send('select_lesson', { lesson: item.id });
  $('lesson-prev').disabled = at <= 0;
  $('lesson-prev').onclick = () => go(order[at - 1]);
  $('lesson-next').disabled = at < 0 || at >= state.guide.lessons.length - 1;
  $('lesson-next').onclick = () => go(order[at + 1]);
  const summary = currentSummary();
  if (summary) {
    for (const details of document.querySelectorAll('#lesson .step')) {
      const done = Boolean(summary.steps.find((s) => s.id === details.dataset.step)?.done);
      details.dataset.done = String(done);
      details.querySelector('input').checked = done;
    }
    const progress = $('lesson-progress');
    if (progress) {
      setProgress(progress, summary.done, summary.total);
      $('lesson-count').textContent = `${summary.done} of ${summary.total} steps`;
    }
  }
  const old = document.querySelector('#lesson .lesson-checks');
  if (old && lesson.checks.length && old.dataset.signature !== doctorSignature()) old.replaceWith(checksBox());
  const review = $('ask-review');
  if (review) {
    review.disabled = state.flow.status !== 'ready' || !state.flow.flow?.pr;
    review.title = review.disabled ? 'Select the issue and its linked PR in Flow tracker first.' : 'Ask Copilot for a read-only comparison.';
  }
}

function renderGuide() {
  renderSidebar();
  if (!state.guide.selected) {
    lesson = null;
    $('lesson').replaceChildren(el('p', { class: 'flash flash-warn', text: 'No lessons found in docs/.' }));
  } else if (state.guide.selected !== lesson?.id) {
    lesson = null;
    $('lesson').replaceChildren();
    loadSelectedLesson();
  } else syncLesson();
}

/* Doctor */

function renderDoctor() {
  const doctor = state.doctor;
  $('doctor-run').disabled = doctor.status === 'loading';
  $('doctor-run').textContent = doctor.status === 'loading' ? 'Checking' : doctor.report ? 'Run again' : 'Run the checks';
  $('doctor-error').hidden = doctor.status !== 'error';
  if (doctor.status === 'error') $('doctor-error').textContent = doctor.error;
  const body = $('doctor-body');
  body.replaceChildren();
  const report = doctor.report;
  $('doctor-meta').textContent = report ? `Checked ${report.repo ?? 'this repository'} at ${timeText(doctor.fetchedAt)}.` : doctor.status === 'loading' ? 'Checking.' : 'Not run yet.';
  if (!report) return;
  const groups = Object.entries(CHECK_GUIDANCE).map(([group, [tone, title, mark]]) => ({
    group, tone, title, mark, checks: doctor.guidance.filter((check) => check.guidance === group),
  })).filter(({ checks }) => checks.length);
  if (groups.length) body.append(el('div', { class: 'summary-line', role: 'group', 'aria-label': 'Doctor result counts' },
    groups.map(({ tone, mark, checks }) => label(tone, `${mark} ${checks.length}`))));
  body.append(el('p', { class: 'meta', text: nextStepText() }));
  for (const { group, tone, title, mark, checks } of groups) {
    const rows = checks.map((check) => el('li', { class: 'Box-row check' },
      label(tone, mark),
      el('div', {}, el('strong', { text: check.title }), el('span', { class: 'muted', text: check.detail }),
        check.fix && check.status !== 'ok' ? el('p', { class: 'fix' }, 'Fix: ', el('code', { text: check.fix })) : null)));
    body.append(['later', 'ready', 'info'].includes(group)
      ? el('details', { class: 'group Box' }, el('summary', { class: 'Box-header' }, el('strong', { text: `${title} (${checks.length})` })), el('ul', { class: 'checks' }, rows))
      : el('section', { class: 'group Box' }, el('div', { class: 'Box-header' }, el('h2', { class: 'Box-title', text: title })), el('ul', { class: 'checks' }, rows)));
  }
}

/* Flow tracker */

function externalLink(raw, text, suffix = '') {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (suffix) {
      url.pathname += suffix;
      url.search = '';
      url.hash = '';
    }
    return el('a', { href: url.href, target: '_blank', rel: 'noopener noreferrer', text });
  } catch {
    return null;
  }
}

function stageRail(stages, { detail = (s) => s.detail, when } = {}) {
  return stages.map((stage) => el('li', { class: 'Box-row', 'data-status': stage.status },
    el('span', { class: 'mark', 'aria-hidden': 'true', text: MARKS[stage.status] ?? String(stage.order) }),
    el('div', { class: 'name' }, stage.title, label(TONES[stage.status] ?? 'secondary', stage.status), label('secondary', stage.actor)),
    el('span', { class: 'when', text: when ? when(stage) : '' }),
    el('span', { class: 'detail' }, detail(stage), stage.url ? [' ', externalLink(stage.url, 'Open on GitHub')] : null)));
}

function renderFlow() {
  const flow = state.flow;
  const select = $('flow-issue');
  const issues = [...(flow.issues ?? [])];
  if (flow.flow?.issue && !issues.some(({ number }) => number === flow.issue)) issues.unshift(flow.flow.issue);
  select.replaceChildren(...(issues.length ? issues.map((issue) => el('option', { value: issue.number, text: `#${issue.number} ${issue.title} (${issue.state.toLowerCase()})` })) : [el('option', { value: '', text: 'No issues loaded' })]));
  select.disabled = issues.length === 0 || Boolean(flow.pin) || flow.status === 'loading';
  if (flow.issue && issues.some(({ number }) => number === flow.issue)) select.value = String(flow.issue);
  $('flow-pin').textContent = flow.pin ? 'Unpin issue' : 'Pin this issue';
  $('flow-pin').disabled = flow.status === 'loading' || (!flow.pin && flow.status !== 'ready');
  $('flow-pin-meta').hidden = !flow.pin;
  $('flow-pin-meta').textContent = flow.pin ? `Pinned in this checkout: ${flow.pin.repo} #${flow.pin.number}` : '';
  $('flow-refresh').disabled = flow.status === 'loading';
  $('flow-error').hidden = flow.status !== 'error';
  if (flow.status === 'error') $('flow-error').textContent = flow.error;
  $('flow-meta').textContent = flow.status === 'ready' ? `${flow.repo}, read at ${timeText(flow.fetchedAt)}.` : flow.status === 'loading' ? 'Reading GitHub.' : flow.status === 'empty' ? flow.message : '';
  const body = $('flow-body');
  body.replaceChildren();
  if (flow.status === 'empty') {
    body.append(el('p', { class: 'flash flash-warn' }, 'Create an issue from the issue form, or run ', el('code', { text: 'npm run seed -- --apply' }), ' to create the seed issues. Then press Refresh.'));
    return;
  }
  if (flow.status !== 'ready') return;
  const data = flow.flow;
  const openInApp = (kind, text) => el('button', {
    type: 'button',
    class: 'btn btn-sm',
    onclick: () => send('open_in_app', { kind }).then((result) => result && toast(result.message)),
  }, text);
  const head = el('div', { class: 'flow-head' }, el('strong', { text: `#${data.issue.number} ${data.issue.title}` }),
    flow.canOpenInApp ? openInApp('issue', 'Open issue in Copilot app') : null,
    externalLink(data.issue.url, 'Issue on GitHub'),
    data.pr && flow.canOpenInApp ? openInApp('pull_request', `Open PR #${data.pr.number} in Copilot app`) : null,
    data.pr ? externalLink(data.pr.url, `PR #${data.pr.number} on GitHub`) : null,
    data.pr ? externalLink(data.pr.url, 'PR checks', '/checks') : null,
    externalLink(flow.repoUrl, 'Actions on GitHub', '/actions'),
    data.cycleMs !== null ? label('success', `Issue to deployment: ${durationText(data.cycleMs)}`) : null);
  body.append(head,
    el('div', { class: `next flash${data.complete ? ' flash-success' : ''}` }, el('strong', { text: data.complete ? 'Done' : TURNS[data.turn] ?? 'Next' }), data.hint),
    el('ol', { class: 'rail Box' }, stageRail(data.stages, { when: (stage) => [timeText(stage.at), stage.durationMs ? `+${durationText(stage.durationMs)}` : ''].filter(Boolean).join(' ') })));
}

/* Simulation */

function buildSimulationControls() {
  const select = $('sim-scenario');
  select.replaceChildren(...state.options.scenarios.map((item) => el('option', { value: item.id, text: item.title })));
  select.addEventListener('change', () => send('set_scenario', { scenario: select.value }));
  $('sim-play').addEventListener('click', () => send('playback', { command: sim?.playing ? 'pause' : 'play' }));
  $('sim-step').addEventListener('click', () => send('playback', { command: 'step' }));
  $('sim-reset').addEventListener('click', () => send('playback', { command: 'reset' }));
}

function renderSimulation() {
  if (!sim || !state) return;
  $('sim-scenario').value = sim.scenario;
  $('sim-play').textContent = sim.playing ? 'Pause' : sim.finished ? 'Replay' : sim.count > 0 ? 'Resume' : 'Play';
  $('sim-progress').textContent = `Event ${sim.count} of ${sim.total}`;
  document.body.dataset.playing = String(sim.playing);
  const scenario = state.options.scenarios.find((item) => item.id === sim.scenario);
  $('sim-summary').textContent = scenario?.summary ?? '';
  $('sim-stages').replaceChildren(...stageRail(sim.stages, { detail: (stage) => stage.text }));
  $('sim-log').replaceChildren(...sim.log.map((entry) => el('li', { 'data-status': entry.status, text: `${entry.title}: ${entry.text}` })));
  $('sim-empty').hidden = sim.log.length > 0;
  $('sim-log').scrollTop = $('sim-log').scrollHeight;
}

/* Wiring */

function render() {
  renderTop();
  renderGuide();
  renderDoctor();
  renderFlow();
  onViewShown();
  focusResumedStep();
}

function init() {
  for (const tab of document.querySelectorAll('[role="tab"]')) {
    tab.addEventListener('click', () => send('show_view', { view: tab.dataset.view }));
    tab.addEventListener('keydown', (event) => {
      const at = VIEWS.indexOf(tab.dataset.view);
      const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: VIEWS.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const view = VIEWS[(next + VIEWS.length) % VIEWS.length];
      send('show_view', { view }).then(() => $(`tab-${view}`).focus());
    });
  }
  $('doctor-run').addEventListener('click', () => send('run_doctor', {}));
  $('guide-try').addEventListener('click', () => send('show_view', { view: 'simulate' }));
  $('guide-resume').addEventListener('click', resumeWorkshop);
  $('sim-guide').addEventListener('click', resumeWorkshop);
  $('flow-refresh').addEventListener('click', () => send('refresh_flow', {}));
  $('flow-issue').addEventListener('change', (event) => send('refresh_flow', { issue: Number(event.target.value) }));
  $('flow-pin').addEventListener('click', async () => {
    const result = await send('pin_issue', { pinned: !state.flow.pin });
    if (result && !result.pin) await send('refresh_flow', {});
  });
  $('lesson').addEventListener('click', (event) => {
    const link = event.target.closest('a[data-doc]');
    if (!link) return;
    event.preventDefault();
    const path = link.dataset.doc;
    fetch(`/doc-lesson?path=${encodeURIComponent(path)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((found) => (found ? send('select_lesson', { lesson: found.id }) : toast(`That file is in the repository: ${path}`)));
  });
  buildOptionalToggle();

  const events = new EventSource('/events');
  events.addEventListener('state', (event) => {
    const first = state === null;
    state = JSON.parse(event.data);
    if (first) buildSimulationControls();
    render();
    renderSimulation();
  });
  events.addEventListener('simulation', (event) => {
    sim = JSON.parse(event.data);
    renderSimulation();
  });
}

init();
