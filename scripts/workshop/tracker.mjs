// Follows one issue through the nine stages of the flow. deriveFlow() is pure (facts in, stages out);
// fetchFlowFacts() reads the facts with the user's own gh login. Everything here is read-only.

import { COPILOT_ASSIGNEE_PATTERN, COPILOT_REVIEWER_PATTERN, DEPLOY_WORKFLOW, LABEL_BLOCKED, LABEL_NEEDS_INFO, LABEL_READY, STAGES, parseAnalysisMarker } from './flow.mjs';
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createGh, defaultRunner, parseFlags, repoInfo } from './gh.mjs';

const time = (value) => (value ? new Date(value).getTime() : null);
const isCopilotReviewer = (login = '') => COPILOT_REVIEWER_PATTERN.test(login);
const labelNames = (issue) => (issue?.labels ?? []).map((label) => (typeof label === 'string' ? label : label.name));
const firstAt = (items, pick) => {
  const times = items.map(pick).map(time).filter((t) => t !== null);
  return times.length > 0 ? new Date(Math.min(...times)).toISOString() : null;
};

// facts.issue: number, title, url, state, createdAt, labels, assignees, comments[{author, body, createdAt}]
// facts.events: timeline events [{event, createdAt, label, assignee}] (labeled, assigned)
// facts.pr: number, url, state, isDraft, createdAt, mergedAt, mergeCommit, reviews[{author, state, submittedAt}] or null
// facts.runs: deploy workflow runs [{status, conclusion, headSha, url, createdAt, updatedAt}] or null
// facts.mergeBypass: { actor, at } when the merge went through a ruleset bypass, otherwise null
export function deriveFlow(facts) {
  const issue = facts.issue;
  const labels = labelNames(issue);
  const events = facts.events ?? [];
  const comments = issue.comments ?? [];
  const pr = facts.pr ?? null;
  const reviews = pr?.reviews ?? [];
  const runs = facts.runs ?? [];

  const analysis = comments.find((comment) => parseAnalysisMarker(comment.body));
  const marker = analysis ? parseAnalysisMarker(analysis.body) : null;
  const verdict = labels.includes(LABEL_BLOCKED) ? 'blocked' : labels.includes(LABEL_NEEDS_INFO) ? 'needs-info' : labels.includes(LABEL_READY) ? 'ready' : null;
  const stopped = verdict === 'blocked' || verdict === 'needs-info' ? verdict : null;
  const verdictLabel = { blocked: LABEL_BLOCKED, 'needs-info': LABEL_NEEDS_INFO, ready: LABEL_READY }[verdict];
  const verdictAt = verdict ? firstAt(events.filter((e) => e.event === 'labeled' && e.label === verdictLabel), (e) => e.createdAt) : null;

  const assignedEvent = events.find((e) => e.event === 'assigned' && COPILOT_ASSIGNEE_PATTERN.test(e.assignee ?? ''));
  const assignedNow = (issue.assignees ?? []).some((a) => COPILOT_ASSIGNEE_PATTERN.test(typeof a === 'string' ? a : a.login ?? ''));

  const copilotReview = reviews.find((review) => isCopilotReviewer(review.author));
  const humanReviews = reviews.filter((review) => !isCopilotReviewer(review.author) && review.state !== 'PENDING');
  const lastHuman = [...humanReviews].reverse().find((review) => ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(review.state));
  const approval = lastHuman?.state === 'APPROVED' ? lastHuman : null;
  const merged = pr?.state === 'MERGED';
  const mergeSha = pr?.mergeCommit?.oid ?? pr?.mergeCommit ?? null;
  const run = merged ? runs.find((r) => r.headSha === mergeSha) ?? null : null;
  const bypass = merged && !approval ? facts.mergeBypass ?? null : null;

  const base = {
    issue: { at: issue.createdAt, detail: `Opened by ${issue.author?.login ?? issue.author ?? 'a person'}`, url: issue.url },
    analysed: analysis
      ? { at: analysis.createdAt, detail: 'Analyzed by the issue-analyst workflow', url: analysis.url }
      : { status: 'pending', detail: 'Waiting for the analyst comment' },
    ready: stopped
      ? { status: 'stopped', at: verdictAt, detail: stopped === 'needs-info' ? 'The analyst asked for more information (agent:needs-info)' : 'The analyst says this is out of scope for agents (agent:blocked)' }
      : verdict === 'ready'
        ? { at: verdictAt, detail: 'Labeled agent:ready' }
        : { status: 'pending', detail: 'No verdict label yet' },
    assigned:
      assignedEvent || assignedNow
        ? { at: assignedEvent?.createdAt ?? null, detail: 'Assigned to Copilot' }
        : { status: 'pending', detail: 'Waiting for a person to assign Copilot' },
    pr: pr ? { at: pr.createdAt, detail: `Pull request #${pr.number}${pr.isDraft ? ' (draft)' : ''}`, url: pr.url } : { status: 'pending', detail: 'Copilot has not opened a pull request yet' },
    'ai-review': copilotReview
      ? { at: copilotReview.submittedAt, detail: 'Copilot reviewed the pull request' }
      : { status: 'pending', detail: pr ? 'Waiting for the Copilot code review' : 'No pull request yet' },
    'human-review': approval
      ? { at: approval.submittedAt, detail: `Approved by ${approval.author}` }
      : bypass
        ? { status: 'skipped', detail: `No approval: ${bypass.actor ?? 'an administrator'} merged with the ruleset bypass (the solo shortcut from Module 3)` }
        : lastHuman?.state === 'CHANGES_REQUESTED'
          ? { status: 'failed', at: lastHuman.submittedAt, detail: `${lastHuman.author} requested changes` }
          : { status: 'pending', detail: pr ? 'Waiting for a person to approve' : 'No pull request yet' },
    merged: merged ? { at: pr.mergedAt, detail: `Merged pull request #${pr.number}` } : { status: 'pending', detail: pr?.state === 'CLOSED' ? 'The pull request was closed without merging' : 'Not merged yet' },
    deployed: run
      ? run.status !== 'completed'
        ? { status: 'active', at: run.createdAt, detail: 'The Deploy workflow is running', url: run.url }
        : run.conclusion === 'success'
          ? run.deployConclusion === 'success'
            ? { at: run.updatedAt, detail: 'The Deploy workflow published to Pages', url: run.url }
            : { status: run.deployConclusion === 'skipped' ? 'skipped' : 'stopped', detail: run.deployConclusion === 'skipped' ? 'The Pages deploy job was skipped' : 'The workflow finished, but a successful Pages deploy was not verified', url: run.url }
          : { status: 'failed', at: run.updatedAt, detail: `The Deploy workflow ${run.conclusion}`, url: run.url }
      : { status: 'pending', detail: merged ? 'Waiting for the Deploy workflow' : 'Not merged yet' },
  };

  const stages = STAGES.map((stage) => {
    const state = base[stage.id];
    const status = state.status ?? 'done';
    return {
      id: stage.id,
      order: stage.order,
      title: stage.title,
      actor: stage.actor,
      status,
      at: state.at ?? null,
      detail: state.detail,
      ...(state.url ? { url: state.url } : {}),
    };
  });

  // A stage nobody did, while a later stage happened (for example a merge before the ruleset existed), is skipped.
  const lastDone = stages.reduce((found, stage, index) => (stage.status === 'done' ? index : found), -1);
  stages.forEach((stage, index) => {
    if ((stage.status === 'pending' || stage.status === 'stopped') && index < lastDone) {
      stage.detail = stage.status === 'stopped' ? `${stage.detail}, but a person carried on` : 'Skipped: no sign of this stage, and a later stage happened';
      stage.status = 'skipped';
    }
  });

  // After a stop, later stages stay pending. The first unfinished stage is the current one.
  const firstOpen = stages.findIndex((stage) => stage.status !== 'done' && stage.status !== 'skipped');
  stages.forEach((stage, index) => {
    if (stage.status === 'pending' && index === firstOpen && !stopped) stage.status = 'active';
  });

  let previous = null;
  for (const stage of stages) {
    if (stage.status === 'done' && stage.at) {
      stage.durationMs = previous !== null ? Math.max(0, time(stage.at) - previous) : 0;
      previous = time(stage.at);
    }
  }
  const complete = stages.every((stage) => stage.status === 'done' || stage.status === 'skipped') && stages.at(-1).status === 'done';
  const last = [...stages].reverse().find((stage) => stage.status === 'done' && stage.at);
  const cycleMs = complete && last ? Math.max(0, time(last.at) - time(issue.createdAt)) : null;
  const current = stages.find((stage) => stage.status === 'active' || stage.status === 'failed' || stage.status === 'stopped')?.id ?? null;
  const flow = {
    issue: { number: issue.number, title: issue.title, url: issue.url, state: issue.state },
    verdict,
    stopped,
    stages,
    current,
    complete,
    cycleMs,
    pr: pr ? { number: pr.number, url: pr.url, state: pr.state, isDraft: pr.isDraft === true } : null,
  };
  return { ...flow, turn: nextActor(flow), hint: nextHint(flow) };
}

function nextActor(flow) {
  const stage = flow.stages.find(({ id }) => id === flow.current);
  if (!stage) return null;
  if (stage.status === 'stopped' || stage.status === 'failed' || flow.pr?.state === 'CLOSED') return 'person';
  if (stage.id === 'ai-review' && flow.pr?.isDraft) return 'person';
  if (stage.id === 'human-review') return 'reviewer';
  return stage.actor;
}

const STAGE_HINTS = {
  issue: 'Write the issue from the issue form, with acceptance criteria.',
  analysed: 'Wait for the analyst: open the Actions tab and the Issue analyst workflow run.',
  ready: 'The analyst has not set a verdict label yet. Read its comment.',
  assigned: 'Read the analysis. If you agree that the issue is ready, assign Copilot to it.',
  pr: 'Copilot is working in its own branch. Follow the session from the issue or from the Agents panel.',
  'ai-review': 'The Copilot code review should appear soon. If it does not, check the ruleset from Module 3.',
  'human-review': 'Read the diff, the checks and the Copilot review, then approve as a person.',
  merged: 'Merge the pull request when the checks are green.',
  deployed: 'Open the Actions tab and follow the Deploy workflow.',
};

function nextHint(flow) {
  if (flow.complete) return 'Done. Open the live site and confirm the change.';
  if (flow.stages.at(-1).status === 'skipped') return 'Pages deployment was skipped. Open the Deploy run to check why.';
  if (flow.stopped === 'needs-info') return 'A person answers the analyst questions in the issue. Nothing moves on until then.';
  if (flow.stopped === 'blocked') return 'A person decides: split the issue, change it, or do it by hand.';
  const stage = flow.stages.find((s) => s.id === flow.current);
  if (flow.pr?.state === 'CLOSED') return 'The pull request closed without merging. A person decides whether to reopen it or follow a replacement.';
  if (stage?.id === 'ai-review' && flow.pr?.isDraft) return 'Inspect the draft pull request. A person marks it ready for review and approves workflow runs if required.';
  if (stage?.id === 'deployed' && stage.status === 'stopped') return `${stage.detail}. Open the Deploy run to check.`;
  if (stage?.status === 'failed') return stage.id === 'deployed' ? 'Open the failed run, then revert the merge with a pull request.' : 'Fix what the stage reports, then let the flow continue.';
  return stage ? STAGE_HINTS[stage.id] : '';
}

export function formatDuration(ms) {
  if (ms === null || ms === undefined) return '';
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? `${hours} h ${rest} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return `${days} d ${hours % 24} h`;
}

const flattenPages = (pages) => (Array.isArray(pages) ? pages.flat() : []);

export function listFlowIssues(gh, repo, { limit = 30 } = {}) {
  const issues = gh.json(['issue', 'list', '--repo', repo, '--state', 'all', '--limit', String(limit), '--json', 'number,title,state,labels,createdAt,url']);
  return (issues ?? []).map((issue) => ({
    number: issue.number,
    title: issue.title,
    state: issue.state,
    url: issue.url,
    createdAt: issue.createdAt,
    labels: labelNames(issue),
    hasFlowLabel: labelNames(issue).some((name) => name.startsWith('agent:')),
  }));
}

// The latest issue the flow has touched, else the latest issue.
export function pickDefaultIssue(issues) {
  const sorted = [...issues].sort((a, b) => time(b.createdAt) - time(a.createdAt));
  return (sorted.find((issue) => issue.hasFlowLabel) ?? sorted[0])?.number ?? null;
}

function timelineEvents(timeline) {
  return timeline.flatMap((item) => {
    if (item.event === 'labeled') return [{ event: 'labeled', createdAt: item.created_at, label: item.label?.name }];
    if (item.event === 'assigned') return [{ event: 'assigned', createdAt: item.created_at, assignee: item.assignee?.login }];
    return [];
  });
}

function linkedPullRequestNumber(timeline, repo) {
  const refs = timeline
    .filter((item) => item.event === 'cross-referenced' && item.source?.issue?.pull_request)
    .map((item) => item.source.issue)
    .filter((ref) => ref.repository_url?.toLowerCase().endsWith(`/repos/${repo.toLowerCase()}`));
  // Prefer a PR opened by Copilot in this repository.
  const preferred = refs.find((ref) => COPILOT_ASSIGNEE_PATTERN.test(ref.user?.login ?? '')) ?? refs[0];
  return preferred?.number ?? null;
}

// The ruleset's rule-suite log records a merge that bypassed the rules. Reading it can need more access than the
// rest of the tracker, so a failure only means the tracker cannot tell.
export function findMergeBypass(gh, repo, pr) {
  const sha = pr?.mergeCommit?.oid ?? pr?.mergeCommit ?? null;
  if (pr?.state !== 'MERGED' || !sha || !pr.baseRefName) return null;
  try {
    const ref = encodeURIComponent(`refs/heads/${pr.baseRefName}`);
    const suites = gh.json(['api', `repos/${repo}/rulesets/rule-suites?ref=${ref}&time_period=month&per_page=100`]);
    const suite = (Array.isArray(suites) ? suites : []).find((s) => s.after_sha === sha && s.result === 'bypass');
    return suite ? { actor: suite.actor_name ?? null, at: suite.pushed_at ?? null } : null;
  } catch {
    return null;
  }
}

export function fetchFlowFacts(gh, repo, number) {
  const issue = gh.json(['issue', 'view', String(number), '--repo', repo, '--json', 'number,title,url,state,createdAt,closedAt,author,labels,assignees,comments']);
  issue.comments = (issue.comments ?? []).map((comment) => ({ author: comment.author?.login, body: comment.body, createdAt: comment.createdAt, url: comment.url }));
  const timeline = flattenPages(gh.json(['api', '--paginate', '--slurp', `repos/${repo}/issues/${number}/timeline?per_page=100`]));
  const prNumber = linkedPullRequestNumber(timeline, repo);
  let pr = null;
  if (prNumber) {
    const raw = gh.json(['pr', 'view', String(prNumber), '--repo', repo, '--json', 'number,url,state,isDraft,createdAt,mergedAt,mergeCommit,author,reviews,headRefName,baseRefName']);
    pr = { ...raw, reviews: (raw.reviews ?? []).map((review) => ({ author: review.author?.login, state: review.state, submittedAt: review.submittedAt })) };
  }
  let runs = null;
  let mergeBypass = null;
  if (pr?.state === 'MERGED') {
    runs = gh.json(['run', 'list', '--repo', repo, '--workflow', DEPLOY_WORKFLOW, '--limit', '30', '--json', 'databaseId,status,conclusion,headSha,url,createdAt,updatedAt']);
    const run = runs?.find((candidate) => candidate.headSha === pr.mergeCommit?.oid);
    if (run?.conclusion === 'success' && run.databaseId) {
      try {
        const detail = gh.json(['run', 'view', String(run.databaseId), '--repo', repo, '--json', 'jobs']);
        run.deployConclusion = detail?.jobs?.find((job) => job.name === 'deploy')?.conclusion;
      } catch {
        run.deployConclusion = 'unverified';
      }
    }
    if (!pr.reviews.some((review) => review.state === 'APPROVED' && !isCopilotReviewer(review.author))) {
      mergeBypass = findMergeBypass(gh, repo, pr);
    }
  }
  return { issue, events: timelineEvents(timeline), pr, runs, mergeBypass };
}

export function trackIssue(number, { repo, runner = defaultRunner } = {}) {
  const gh = createGh(runner);
  const info = repoInfo(gh, repo);
  return { repo: info.repo, flow: deriveFlow(fetchFlowFacts(gh, info.repo, number)) };
}

const USAGE = `Usage: npm run track -- [options]

Follows one issue through the nine stages. Read-only: it only reads from GitHub.

Options:
  --repo owner/name  Repository to read (default: the current gh repository)
  --issue N          Issue number (default: the latest issue the flow has touched)
  --expect-repo-url  Stop if the current repository URL differs from the saved target
  --list             List the recent issues instead
  --json             Print JSON
  --help             Show this help`;

const MARK = { done: '[x]', active: '[>]', pending: '[ ]', skipped: '[-]', failed: '[!]', stopped: '[!]' };

export function formatFlow(flow) {
  const lines = [`#${flow.issue.number} ${flow.issue.title}`];
  for (const stage of flow.stages) {
    const took = stage.durationMs ? ` (${formatDuration(stage.durationMs)})` : '';
    lines.push(`  ${MARK[stage.status]} ${stage.order}. ${stage.title}${took}: ${stage.detail}`);
  }
  lines.push('', `Next: ${flow.hint}`);
  if (flow.cycleMs !== null) lines.push(`Issue to deployment: ${formatDuration(flow.cycleMs)}`);
  return lines.join('\n');
}

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const options = parseFlags(argv, { values: ['--issue', '--expect-repo-url'], switches: ['--json', '--list'] });
  if (options.help) {
    log(USAGE);
    return { help: true };
  }
  const gh = createGh(deps.runner ?? defaultRunner);
  const info = repoInfo(gh, options.repo);
  if (options.expectRepoUrl && info.url?.toLowerCase() !== options.expectRepoUrl.toLowerCase()) {
    throw new Error('This checkout now targets a different GitHub repository. Unpin the saved issue before continuing.');
  }
  const issues = listFlowIssues(gh, info.repo);
  if (options.list) {
    log(options.json ? JSON.stringify({ repo: info.repo, issues }, null, 2) : issues.map((i) => `#${i.number} [${i.state}] ${i.title}`).join('\n') || 'No issues.');
    return { repo: info.repo, issues };
  }
  const number = options.issue ? Number(options.issue) : pickDefaultIssue(issues);
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(options.issue ? `Invalid --issue: ${options.issue}` : 'This repository has no issues yet. Create one from the issue form.');
  }
  const flow = deriveFlow(fetchFlowFacts(gh, info.repo, number));
  const payload = { repo: info.repo, repoUrl: info.url, issues, flow };
  log(options.json ? JSON.stringify(payload, null, 2) : formatFlow(flow));
  return payload;
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`track: ${error.message}`);
    process.exitCode = 1;
  }
}
