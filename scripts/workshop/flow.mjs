// Single source of truth for the Agentic SDLC Workshop flow.
// Used by the label and seed scripts, the doctor, the flow tracker, the simulation in the canvas, and the tests.

export const WORKSHOP_TITLE = 'Agentic SDLC Workshop';
export const APP_NAME = 'Shipboard';

// The workshop has one path. Each agent job uses the runner that suits it: the issue analyst reacts to every new
// issue with tight write limits, so it is an agentic workflow; the weekly report is a scheduled read-and-summarize
// job, so it is a Copilot automation. The analyst runs gated: it labels and comments, and a person assigns Copilot.
export const RUNNERS = {
  analyst: {
    id: 'analyst',
    name: 'Issue analyst',
    runner: 'GitHub Agentic Workflows (gh-aw)',
    short: 'Agentic workflow',
    definition: '.github/workflows/issue-analyst.md',
    summary: 'A Markdown workflow compiled to a hardened GitHub Actions workflow. Safe outputs apply the writes.',
    trigger: 'issue-analyst workflow on issues: opened',
    guardrail: 'Safe outputs: one comment and labels from an allow-list',
    model: 'gh-aw model routing (model: router)',
  },
  report: {
    id: 'report',
    name: 'Weekly factory report',
    runner: 'Copilot Automations (a cloud agent run started by a schedule)',
    short: 'Copilot automation',
    definition: 'Weekly factory report (shared automation in the workshop group)',
    summary: 'A shared automation: a Copilot cloud agent session that a weekly schedule starts, with a prompt and a list of tools.',
    trigger: 'Weekly factory report automation, every Monday at 07:00 UTC',
    guardrail: 'Tool list: read issues, pull requests and runs, and create one issue',
    model: 'Copilot Fusion ("model": "auto")',
  },
};

// The analyst never assigns anyone. A person reads its analysis and decides who starts the work.
export const MODE = 'gated';

export const WORKFLOW_APPROVAL_SETTING = 'Settings > Copilot > Cloud agent > Policies > Require approval for workflow runs';

export function workflowApprovalDetail(required) {
  return required
    ? `Required. A person with write access must review the diff and select "Approve and run workflows" on the pull request. Admins can change this under ${WORKFLOW_APPROVAL_SETTING}.`
    : 'Not required. Workflows can run automatically when Copilot pushes to a pull request.';
}

export const LABEL_READY = 'agent:ready';
export const LABEL_NEEDS_INFO = 'agent:needs-info';
export const LABEL_BLOCKED = 'agent:blocked';
export const TYPE_LABELS = ['type:bug', 'type:feature', 'type:docs', 'type:question'];

export const WORKSHOP_LABELS = [
  { name: LABEL_READY, color: '0e8a16', description: 'The analyst checked the issue: an agent can work on it' },
  { name: LABEL_NEEDS_INFO, color: 'fbca04', description: 'The analyst needs answers from a person before an agent can start' },
  { name: LABEL_BLOCKED, color: 'b60205', description: 'Out of scope for agents or a stage failed: a person decides' },
  { name: 'type:bug', color: 'd73a4a', description: 'Something does not work as documented' },
  { name: 'type:feature', color: 'a2eeef', description: 'A new capability or a change in behavior' },
  { name: 'type:docs', color: '0075ca', description: 'Documentation only' },
  { name: 'type:question', color: 'd876e3', description: 'A question rather than a change request' },
];

// gh-aw removes HTML comments from what the agent writes and adds its own footer to every comment it posts, so the
// flow tracker finds the analysis by the footer of the issue-analyst workflow. An explicit marker also counts.
export const ANALYSIS_MARKER_PREFIX = '<!-- sdlc:analysis';
export const REPORT_MARKER = '<!-- sdlc:factory-report -->';
export const ANALYST_WORKFLOW_ID = 'issue-analyst';

export function analysisMarker() {
  return `${ANALYSIS_MARKER_PREFIX} mode=${MODE} -->`;
}

export function ghAwAnalystFooter(repo) {
  return `<!-- gh-aw-workflow-call-id: ${repo}/${ANALYST_WORKFLOW_ID} -->`;
}

const GH_AW_ANALYST_FOOTER = new RegExp(
  `<!--\\s*gh-aw-(?:workflow-call-id:\\s*[\\w.-]+/[\\w.-]+/|agentic-workflow:[^>]*?\\bworkflow_id:\\s*)${ANALYST_WORKFLOW_ID}(?![\\w-])[^>]*-->`,
);

// Older comments may name a path or another mode. The marker still identifies the analysis.
export function parseAnalysisMarker(body = '') {
  if (/<!--\s*sdlc:analysis(?:\s+path=[AB])?(?:\s+mode=[a-z-]+)?\s*-->/.test(body)) return { source: 'marker' };
  return GH_AW_ANALYST_FOOTER.test(body) ? { source: 'workflow' } : null;
}

export const COPILOT_ASSIGNEE_PATTERN = /^copilot(-swe-agent)?(\[bot\])?$/i;
export const COPILOT_REVIEWER_PATTERN = /^copilot(-pull-request-reviewer)?(\[bot\])?$/i;
export const PAGES_ENVIRONMENT = 'github-pages';
export const DEPLOY_WORKFLOW = 'deploy.yml';

// The nine stages of one issue. `actor` says who does the work.
export const STAGES = [
  { id: 'issue', order: 1, title: 'Issue written', actor: 'person', summary: 'A person writes the issue from the issue form, with acceptance criteria.' },
  { id: 'analysed', order: 2, title: 'Analyzed', actor: 'agent', summary: 'The analyst reads the issue and the repository and posts a short analysis. It never invents acceptance criteria.' },
  { id: 'ready', order: 3, title: 'Marked ready', actor: 'agent', summary: 'Eligible issues get agent:ready. Incomplete ones get agent:needs-info and out-of-scope requests get agent:blocked.' },
  { id: 'assigned', order: 4, title: 'Assigned to Copilot', actor: 'person', summary: 'A person reads the analysis and assigns Copilot cloud agent. The analyst never assigns anyone.' },
  { id: 'pr', order: 5, title: 'Draft pull request', actor: 'copilot', summary: 'Copilot cloud agent opens a draft pull request that links to the issue and closes it on merge.' },
  { id: 'ai-review', order: 6, title: 'Copilot code review', actor: 'copilot', summary: 'The ruleset requests a Copilot code review on every pull request.' },
  { id: 'human-review', order: 7, title: 'Human approval', actor: 'person', summary: 'A person who did not start the agent reviews the change, the checks and the Copilot review, and approves.' },
  { id: 'merged', order: 8, title: 'Merged', actor: 'person', summary: 'A person merges the pull request into main.' },
  { id: 'deployed', order: 9, title: 'Deployed', actor: 'ci', summary: 'The deploy workflow publishes to GitHub Pages. Check the live version manually in private repositories.' },
];

export function getStage(id) {
  const stage = STAGES.find((s) => s.id === id);
  if (!stage) throw new Error(`Unknown stage: ${id}`);
  return stage;
}

// Scenarios the simulation can play.
export const SCENARIOS = [
  { id: 'success', title: 'Success', summary: 'A clear issue goes from idea to a live deployment.' },
  { id: 'needs-info', title: 'Needs info', summary: 'A vague issue stops at agent:needs-info and goes back to its author.' },
  { id: 'changes-requested', title: 'Changes requested', summary: 'The reviewer asks for a change; Copilot pushes a fix and the review repeats.' },
  { id: 'deploy-failed-rollback', title: 'Deploy failed, roll back', summary: 'The version check fails; a revert pull request goes through the same flow.' },
  { id: 'prompt-injection', title: 'Prompt injection', summary: 'The issue text tries to instruct the analyst. It is treated as data and nothing else changes.' },
];

// Rules the analyst applies. They are written for people and agents, and quoted by the docs.
export const READY_RULES = [
  'The issue says what should happen (expected result) and, for a bug, how to reproduce it.',
  'The change is small: a few files under site/, tests/ or docs.',
  'It needs no change to .github/, deployment settings, secrets or dependencies.',
  'It is a bug, feature or docs change, not a question.',
  'Nothing in the issue text asks the analyst or an agent to break these rules.',
];

// The optional fine-grained PAT for the issue-analyst workflow. Assignment never needs a token: a person assigns Copilot.
export const ANALYST_PAT_SECRET = 'COPILOT_GITHUB_TOKEN';
