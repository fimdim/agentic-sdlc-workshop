#!/usr/bin/env node
// The workshop doctor: read-only checks of a repository, each with a hint for the fix. It makes GET requests and
// GraphQL queries only. collectFacts() talks to GitHub; evaluate() is pure, so the canvas and the tests share it.

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { API_VERSION, AUTOMATION_TYPE, GROUP_NAME, MANAGED_NAMES, REPORT_NAME } from '../automations/definitions.mjs';
import { listAutomations, listGroups } from '../automations/github.mjs';
import { ANALYST_PAT_SECRET, COPILOT_ASSIGNEE_PATTERN, WORKFLOW_APPROVAL_SETTING, WORKSHOP_LABELS, workflowApprovalDetail } from './flow.mjs';
import { createGh, defaultRunner, parseFlags, readWorkflowApproval, repoInfo } from './gh.mjs';
import { ROOT } from './guide.mjs';

export const STATUSES = ['ok', 'fail', 'warn', 'info'];

// group: which part of the workshop needs it.
export const CHECK_DEFS = [
  { id: 'gh-auth', group: 'core', title: 'GitHub CLI is signed in' },
  { id: 'repo', group: 'core', title: 'Repository and visibility' },
  { id: 'actions', group: 'core', title: 'GitHub Actions is enabled' },
  { id: 'ci', group: 'core', title: 'CI and deploy workflows are on the default branch' },
  { id: 'pages', group: 'core', title: 'GitHub Pages deploys from GitHub Actions' },
  { id: 'labels', group: 'core', title: 'Workshop labels exist' },
  { id: 'copilot-agent', group: 'core', title: 'Copilot cloud agent can be assigned' },
  { id: 'copilot-workflow-approval', group: 'core', optional: true, title: 'Copilot workflow approval' },
  { id: 'context', group: 'core', title: 'Copilot instructions are on the default branch' },
  { id: 'agent-file', group: 'core', title: 'The issue-analyst agent file exists' },
  { id: 'ruleset', group: 'core', title: 'Branch ruleset requires a pull request and the test check' },
  { id: 'copilot-review', group: 'core', title: 'Copilot code review runs automatically' },
  { id: 'analyst-auth', group: 'analyst', title: 'Issue-analyst workflow authentication' },
  { id: 'analyst-workflow', group: 'analyst', title: 'The issue-analyst workflow is compiled' },
  { id: 'report-automation', group: 'report', title: 'The weekly report automation is enabled and grouped' },
  { id: 'code-scanning', group: 'security', optional: true, title: 'Code scanning default setup' },
  { id: 'secret-scanning', group: 'security', optional: true, title: 'Secret scanning and push protection' },
  { id: 'dependabot', group: 'security', optional: true, title: 'Dependabot alerts and version updates' },
  { id: 'code-quality', group: 'security', optional: true, title: 'GitHub Code Quality' },
  { id: 'ai-scan', group: 'security', optional: true, title: 'AI Scan for repositories' },
];

const FILES = {
  ci: ['.github/workflows/ci.yml', '.github/workflows/deploy.yml'],
  context: ['.github/copilot-instructions.md'],
  agent: ['.github/agents/issue-analyst.agent.md'],
  analystMd: '.github/workflows/issue-analyst.md',
  analystLock: '.github/workflows/issue-analyst.lock.yml',
  dependabot: '.github/dependabot.yml',
};

const SUGGESTED_ACTORS = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){suggestedActors(capabilities:[CAN_BE_ASSIGNED],first:100){nodes{__typename login}}}}`;

function attempt(errors, key, action) {
  try {
    return action();
  } catch (error) {
    errors[key] = String(error.message).split('\n').pop().slice(0, 240);
    return null;
  }
}

// Inspect what Actions runs. Both authentication options set a variable called COPILOT_GITHUB_TOKEN,
// but only the PAT workflow lists it as a secret in the compiler manifest.
function workflowAuth(gh, repo, file) {
  const lock = gh.call(['api', '-H', 'Accept: application/vnd.github.raw+json', `/repos/${repo}/contents/${file}`]);
  const manifest = lock.match(/^# gh-aw-manifest: (.+)$/m);
  const secrets = manifest && JSON.parse(manifest[1]).secrets;
  if (!Array.isArray(secrets)) throw new Error('Missing gh-aw secret manifest');
  const builtIn = /^ +copilot-requests: write\b/m.test(lock);
  const pat = secrets.includes(ANALYST_PAT_SECRET);
  if (builtIn === pat) throw new Error('Expected exactly one Copilot authentication option');
  // The workshop hands over by hand: a workflow that can assign Copilot itself is a leftover to remove.
  const assigns = /assign_to_agent/i.test(lock);
  return { builtIn, assigns };
}

// Every request is a read. A failure is recorded and the check reports "could not check" instead of failing the run.
export function collectFacts(gh, { repo, root = ROOT } = {}) {
  const errors = {};
  const facts = { repo: repo ?? null, collectedAt: new Date().toISOString(), errors, localRoot: root };
  facts.auth = attempt(errors, 'auth', () => {
    gh.call(['auth', 'status', '--active']);
    return { ok: true, login: gh.json(['api', 'user'])?.login ?? null };
  }) ?? { ok: false };
  if (!facts.auth.ok) return facts;

  const info = attempt(errors, 'repo', () => repoInfo(gh, repo));
  if (!info) return facts;
  facts.repo = info.repo;
  facts.visibility = info.visibility;
  facts.isPrivate = info.isPrivate;
  facts.defaultBranch = info.defaultBranch;
  const detail = attempt(errors, 'repoDetail', () => gh.api('GET', `/repos/${info.repo}`));
  facts.ownerType = detail?.owner?.type ?? null;
  facts.securityAndAnalysis = detail?.security_and_analysis ?? null;
  facts.permissions = detail?.permissions ?? null;

  const actions = attempt(errors, 'actions', () => gh.api('GET', `/repos/${info.repo}/actions/permissions`));
  facts.actionsEnabled = actions ? actions.enabled !== false : null;

  facts.pages = attempt(errors, 'pages', () => {
    try {
      const pages = gh.api('GET', `/repos/${info.repo}/pages`);
      return { exists: true, buildType: pages?.build_type ?? null, url: pages?.html_url ?? null };
    } catch (error) {
      if (error.status === 404) return { exists: false };
      throw error;
    }
  });

  facts.labels = attempt(errors, 'labels', () =>
    gh.json(['label', 'list', '--repo', info.repo, '--limit', '300', '--json', 'name']).map((label) => label.name),
  );

  facts.branchRules = attempt(errors, 'branchRules', () =>
    gh.api('GET', `/repos/${info.repo}/rules/branches/${encodeURIComponent(info.defaultBranch)}`),
  );

  const tree = attempt(errors, 'files', () =>
    gh.api('GET', `/repos/${info.repo}/git/trees/${encodeURIComponent(info.defaultBranch)}?recursive=1`),
  );
  facts.files = tree ? (tree.tree ?? []).filter((entry) => entry.type === 'blob').map((entry) => entry.path) : null;

  facts.workflowAuth = null;
  facts.secrets = null;
  if (hasFile(facts, FILES.analystLock)) {
    facts.workflowAuth = attempt(errors, 'workflowAuth', () => workflowAuth(gh, info.repo, FILES.analystLock));
    const secrets = attempt(errors, 'secrets', () => gh.api('GET', `/repos/${info.repo}/actions/secrets?per_page=100`));
    facts.secrets = secrets ? (secrets.secrets ?? []).map((secret) => secret.name) : null;
  }

  const [owner, name] = info.repo.split('/');
  const actors = attempt(errors, 'copilotAssignable', () =>
    gh.json(['api', 'graphql', '-f', `query=${SUGGESTED_ACTORS}`, '-F', `owner=${owner}`, '-F', `name=${name}`]),
  );
  const nodes = actors?.data?.repository?.suggestedActors?.nodes;
  facts.copilotAssignable = Array.isArray(nodes) ? nodes.some((node) => COPILOT_ASSIGNEE_PATTERN.test(node.login ?? '')) : null;
  facts.workflowApprovalRequired = attempt(errors, 'workflowApprovalRequired', () => readWorkflowApproval(gh, info.repo));

  // The documentation lists private and internal repositories, but public repositories also answer: always ask.
  // Group membership needs is_tag_membership_included; some repositories answer 404 to it, so retry without.
  facts.automationGroups = null;
  let membership = true;
  facts.automations = attempt(errors, 'automations', () => {
    try {
      return listAutomations(gh, info.repo);
    } catch (error) {
      if (error.status !== 404) throw error;
      membership = false;
      return listAutomations(gh, info.repo, { tags: false });
    }
  });
  if (facts.automations && membership) facts.automationGroups = attempt(errors, 'automationGroups', () => listGroups(gh, info.repo));

  facts.codeScanning = attempt(errors, 'codeScanning', () => gh.api('GET', `/repos/${info.repo}/code-scanning/default-setup`));
  if (facts.ownerType !== 'User') {
    facts.codeQuality = attempt(errors, 'codeQuality', () => {
      try {
        return gh.api('GET', `/repos/${info.repo}/code-quality/setup`);
      } catch (error) {
        if (error.status === 404 && /Code quality is not available for this repository/i.test(error.message)) return { available: false };
        throw error;
      }
    });
  }
  facts.aiScan = attempt(errors, 'aiScan', () => {
    try {
      return gh.api('GET', `/repos/${info.repo}/code-scanning/ai-scan`);
    } catch (error) {
      if (error.status === 404) return { available: false };
      throw error;
    }
  });
  facts.vulnerabilityAlerts = attempt(errors, 'vulnerabilityAlerts', () => {
    try {
      gh.call(['api', `/repos/${info.repo}/vulnerability-alerts`]);
      return true;
    } catch (error) {
      if (error.status === 404) return false;
      throw error;
    }
  });
  return facts;
}

const result = (def, status, detail, fix) => ({
  id: def.id,
  group: def.group,
  title: def.title,
  optional: Boolean(def.optional),
  status,
  detail,
  ...(fix ? { fix } : {}),
});

const PLAN_LIMIT = /Upgrade to GitHub|requires? (a )?(paid|GitHub (Pro|Team|Enterprise))/i;
const PLAN_ERROR_SOURCE = {
  actions: 'actions',
  pages: 'pages',
  ruleset: 'branchRules',
  'copilot-review': 'branchRules',
  'report-automation': 'automations',
  'code-quality': 'codeQuality',
  'ai-scan': 'aiScan',
};

const couldNot = (facts, key) => {
  const message = facts.errors?.[key];
  if (message && PLAN_LIMIT.test(message)) {
    return 'Your plan does not include this feature for private repositories. Make the repository public or upgrade the plan';
  }
  return `Could not check${message ? `: ${message}` : ''}`;
};

const hasFile = (facts, path) => (facts.files ?? []).includes(path);

function checkCore(def, facts) {
  switch (def.id) {
    case 'gh-auth':
      return facts.auth?.ok
        ? result(def, 'ok', `Signed in${facts.auth.login ? ` as ${facts.auth.login}` : ''}`)
        : result(def, 'fail', 'The GitHub CLI is not signed in', 'Run: gh auth login');
    case 'repo': {
      if (!facts.repo || facts.visibility === undefined) return result(def, 'warn', couldNot(facts, 'repo'));
      return result(def, 'ok', `${facts.repo} is ${facts.visibility.toLowerCase()}`);
    }
    case 'actions':
      if (facts.actionsEnabled === null || facts.actionsEnabled === undefined) return result(def, 'warn', couldNot(facts, 'actions'));
      return facts.actionsEnabled
        ? result(def, 'ok', 'Actions is enabled for the repository')
        : result(def, 'fail', 'Actions is disabled', 'Settings > Actions > General: allow actions.');
    case 'ci': {
      if (!facts.files) return result(def, 'warn', couldNot(facts, 'files'));
      const missing = FILES.ci.filter((file) => !hasFile(facts, file));
      return missing.length === 0
        ? result(def, 'ok', 'ci.yml and deploy.yml are on the default branch')
        : result(def, 'fail', `Missing on ${facts.defaultBranch}: ${missing.join(', ')}`, 'Create the repository from the template, or push the workflows.');
    }
    case 'pages': {
      if (!facts.pages) return result(def, 'warn', couldNot(facts, 'pages'));
      if (!facts.pages.exists) {
        return result(def, 'fail', 'GitHub Pages is not enabled', 'Run: npm run setup -- --apply --only pages (private repositories need a paid plan).');
      }
      return facts.pages.buildType === 'workflow'
        ? result(def, 'ok', facts.pages.url ? `Deploys from GitHub Actions: ${facts.pages.url}` : 'Deploys from GitHub Actions')
        : result(def, 'fail', `Pages source is ${facts.pages.buildType ?? 'unknown'}, not GitHub Actions`, 'Settings > Pages > Source: GitHub Actions.');
    }
    case 'labels': {
      if (!facts.labels) return result(def, 'warn', couldNot(facts, 'labels'));
      const missing = WORKSHOP_LABELS.map((label) => label.name).filter((name) => !facts.labels.includes(name));
      return missing.length === 0
        ? result(def, 'ok', `All ${WORKSHOP_LABELS.length} labels exist`)
        : result(def, 'fail', `Missing: ${missing.join(', ')}`, 'Run: npm run labels -- --apply');
    }
    case 'copilot-agent':
      if (facts.copilotAssignable === null || facts.copilotAssignable === undefined) return result(def, 'warn', couldNot(facts, 'copilotAssignable'));
      return facts.copilotAssignable
        ? result(def, 'ok', 'Copilot is in the list of assignable actors')
        : result(def, 'fail', 'Copilot cannot be assigned in this repository', 'Enable Copilot cloud agent for the repository (and the organization, if it owns it) in the Copilot settings.');
    case 'copilot-workflow-approval':
      if (typeof facts.workflowApprovalRequired !== 'boolean') {
        return result(def, 'warn', couldNot(facts, 'workflowApprovalRequired'), `Check ${WORKFLOW_APPROVAL_SETTING}.`);
      }
      return result(def, 'info', workflowApprovalDetail(facts.workflowApprovalRequired));
    case 'context': {
      if (!facts.files) return result(def, 'warn', couldNot(facts, 'files'));
      return FILES.context.every((file) => hasFile(facts, file))
        ? result(def, 'ok', '.github/copilot-instructions.md exists')
        : result(def, 'fail', 'No .github/copilot-instructions.md on the default branch', 'Run: npm run solution -- module-0 --apply, then commit and push.');
    }
    case 'agent-file': {
      if (!facts.files) return result(def, 'warn', couldNot(facts, 'files'));
      return FILES.agent.every((file) => hasFile(facts, file))
        ? result(def, 'ok', '.github/agents/issue-analyst.agent.md exists')
        : result(def, 'fail', 'No issue-analyst agent file on the default branch', 'Run: npm run solution -- module-0 --apply, then commit and push.');
    }
    case 'ruleset': {
      if (!facts.branchRules) return result(def, 'warn', couldNot(facts, 'branchRules'));
      const types = new Set(facts.branchRules.map((rule) => rule.type));
      const checks = facts.branchRules.filter((rule) => rule.type === 'required_status_checks').flatMap((rule) => rule.parameters?.required_status_checks ?? []);
      const missing = [];
      if (!types.has('pull_request')) missing.push('pull request');
      if (!checks.some((check) => check.context === 'test')) missing.push('the "test" status check');
      return missing.length === 0
        ? result(def, 'ok', `Rules on ${facts.defaultBranch}: ${[...types].join(', ')}`)
        : result(def, 'fail', `Not required on ${facts.defaultBranch}: ${missing.join(', ')}`, 'Run: npm run setup -- --apply --only ruleset (Module 3).');
    }
    case 'copilot-review': {
      if (!facts.branchRules) return result(def, 'warn', couldNot(facts, 'branchRules'));
      return facts.branchRules.some((rule) => rule.type === 'copilot_code_review')
        ? result(def, 'ok', 'The ruleset requests a Copilot code review on pull requests')
        : result(def, 'fail', 'No rule requests Copilot code review automatically', 'Run: npm run setup -- --apply --only ruleset, or add the rule in Settings > Rulesets > Rulesets.');
    }
    default:
      return result(def, 'info', 'Not checked');
  }
}

function checkAnalyst(def, facts) {
  if (!facts.files) return result(def, 'warn', couldNot(facts, 'files'));
  const md = hasFile(facts, FILES.analystMd);
  const lock = hasFile(facts, FILES.analystLock);
  if (def.id === 'analyst-auth') {
    if (!lock) return result(def, 'warn', 'No compiled issue-analyst workflow yet', 'Compile and push the workflow in Module 1.');
    const auth = facts.workflowAuth;
    if (!auth) return result(def, 'warn', `${FILES.analystLock}: ${couldNot(facts, 'workflowAuth')}`, 'Check the workflow permissions and recompile with gh aw compile --strict.');
    if (!auth.builtIn && !facts.secrets) {
      return result(def, 'warn', `${couldNot(facts, 'secrets')}. Reading secret names needs admin access.`, `Check ${ANALYST_PAT_SECRET} under Settings > Secrets and variables > Actions.`);
    }
    if (!auth.builtIn && !facts.secrets.includes(ANALYST_PAT_SECRET)) {
      return result(def, 'fail', `Missing: ${ANALYST_PAT_SECRET}`, `gh aw secrets set ${ANALYST_PAT_SECRET}`);
    }
    if (auth.assigns) {
      return result(def, 'warn', `${FILES.analystLock} can assign Copilot itself. In this workshop a person assigns Copilot.`, 'Run: npm run solution -- analyse --apply, then compile, commit and push.');
    }
    return auth.builtIn
      ? result(def, 'ok', 'GITHUB_TOKEN configured for Copilot requests. Check the Actions run to confirm access.')
      : result(def, 'ok', `${ANALYST_PAT_SECRET} exists`);
  }
  if (md && lock) return result(def, 'ok', 'issue-analyst.md and issue-analyst.lock.yml are on the default branch');
  if (md) return result(def, 'fail', 'issue-analyst.md has no compiled .lock.yml', 'Run: gh aw compile --strict, then commit both files.');
  return result(def, 'fail', 'No issue-analyst workflow on the default branch', 'Run: npm run solution -- analyse --apply, compile, commit and push.');
}

// The weekly report is a shared automation in the workshop automation group (Module 5).
function checkReport(def, facts) {
  if (!facts.automations) {
    const fix = facts.isPrivate === false
      ? 'Open the Copilot app and check the Automations view. GitHub documents automations for private and internal repositories: if this public repository has no Automations view, use a private copy.'
      : 'Open the Copilot app and check the Automations view.';
    return result(def, 'warn', `${couldNot(facts, 'automations')}. Your Copilot plan or organization policy may not allow automations here.`, fix);
  }
  const fix = 'Run: npm run automations -- --apply';
  const workshop = facts.automations.filter((automation) => MANAGED_NAMES.includes(automation.name));
  const report = workshop.find((automation) => automation.type === AUTOMATION_TYPE && automation.name === REPORT_NAME);
  if (!report) return result(def, 'fail', `No shared automation named "${REPORT_NAME}" yet (Module 5)`, fix);

  const problems = [];
  const personal = workshop.filter((automation) => automation.type !== AUTOMATION_TYPE);
  if (personal.length > 0) problems.push(`your personal "${REPORT_NAME}" duplicates the shared automation, so one schedule can start two runs`);
  if (report.enabled === false) problems.push(`"${REPORT_NAME}" is disabled`);
  let grouping = `group not checked: ${couldNot(facts, 'automationGroups').toLowerCase()}`;
  if (facts.automationGroups) {
    const group = facts.automationGroups.find((tag) => tag.name === GROUP_NAME);
    if (!group || !(report.tag_ids ?? []).includes(group.id)) problems.push(`"${REPORT_NAME}" is not in the group "${GROUP_NAME}"`);
    grouping = `in the group "${GROUP_NAME}"`;
  }
  if (problems.length > 0) return result(def, 'warn', `Found: ${problems.join('; ')}`, fix);
  return result(def, 'ok', `"${REPORT_NAME}" is shared, enabled and ${grouping}`);
}
function checkSecurity(def, facts) {
  const settings = facts.securityAndAnalysis ?? {};
  const optional = (detail, fix) => result(def, 'info', detail, fix);
  switch (def.id) {
    case 'code-scanning': {
      const state = facts.codeScanning?.state;
      if (state === 'configured') return result(def, 'ok', `Default setup is on${facts.codeScanning.languages?.length ? ` (${facts.codeScanning.languages.join(', ')})` : ''}`);
      return optional('Not enabled (optional). Needs a public repository, or an organization on GitHub Team or Enterprise with GitHub Code Security.', 'Settings > Security and quality > Advanced Security > Code Security > CodeQL analysis: Set up > Default.');
    }
    case 'secret-scanning': {
      const scanning = settings.secret_scanning?.status === 'enabled';
      const push = settings.secret_scanning_push_protection?.status === 'enabled';
      if (scanning && push) return result(def, 'ok', 'Secret scanning and push protection are on');
      if (scanning) return optional('Secret scanning is on, push protection is off (optional)', 'Settings > Security and quality > Advanced Security: enable Push protection.');
      return optional('Not enabled, or not readable with your permissions (optional)', 'Settings > Security and quality > Advanced Security: enable Secret Protection, then Push protection.');
    }
    case 'dependabot': {
      const version = hasFile(facts, FILES.dependabot);
      if (facts.vulnerabilityAlerts && version) return result(def, 'ok', 'Alerts are on and .github/dependabot.yml exists');
      if (facts.vulnerabilityAlerts || version) return optional(`${facts.vulnerabilityAlerts ? 'Alerts are on' : 'Alerts are off, or not readable without admin access'}; ${version ? 'dependabot.yml exists' : 'no dependabot.yml'} (optional)`, 'Run: npm run solution -- security --apply');
      return optional('Not set up, or alerts not readable without admin access (optional)', 'Run: npm run solution -- security --apply and enable Dependabot alerts.');
    }
    case 'code-quality': {
      if (facts.ownerType === 'User') return {
        ...optional('Not applicable: GitHub Code Quality requires an organization-owned repository. Skip step 6.5 or use an organization-owned workshop copy.'),
        availability: 'not-applicable',
      };
      const setup = facts.codeQuality;
      if (setup?.state === 'configured') return result(def, 'ok', `Enabled${setup.languages?.length ? ` (${setup.languages.join(', ')})` : ''}; AI findings ${setup.ai_findings_option === 'on_push' ? 'on' : 'off'}`);
      if (setup?.state === 'not-configured') return optional('Not enabled (optional)', 'Settings > Code quality: Enable code quality. See lesson 6.5 in Module 6.');
      const fix = 'Check your access and the organization or enterprise Code Quality settings. See lesson 6.5 in Module 6.';
      if (setup?.available === false) return optional('GitHub reports Code Quality is not available for this repository (optional).', fix);
      const detail = setup ? 'Could not check: GitHub returned an unexpected Code Quality setup state' : couldNot(facts, 'codeQuality');
      return result(def, 'warn', `${detail} (optional)`, fix);
    }
    case 'ai-scan': {
      const scan = facts.aiScan;
      if (!scan) return optional(`${couldNot(facts, 'aiScan')} (optional)`, 'See lesson 6.2 in Module 6.');
      if (scan.available === false) return optional('Not available for this repository (optional). Private repositories need an organization with GitHub Code Security or GitHub Advanced Security.', 'See lesson 6.2 in Module 6.');
      if (scan.repository_scan !== 'enabled') return optional('Not enabled (optional)', 'Settings > Security and quality > Advanced Security > Code Security: AI Scan for repositories. See lesson 6.2 in Module 6.');
      return result(def, 'ok', `Enabled; weekly scan ${scan.scheduled_repository_scan === 'enabled' ? 'on' : 'off'}`);
    }
    default:
      return optional('Not checked');
  }
}

export function evaluate(facts) {
  const checks = CHECK_DEFS.map((def) => {
    if (def.id === 'gh-auth') return checkCore(def, facts);
    if (!facts.auth?.ok) return result(def, 'warn', 'Skipped: sign in first');
    if (def.group === 'core') return checkCore(def, facts);
    if (def.group === 'analyst') return checkAnalyst(def, facts);
    if (def.group === 'report') return checkReport(def, facts);
    return checkSecurity(def, facts);
  }).map((check) => {
    if (check.status === 'ok') return check;
    const source = PLAN_ERROR_SOURCE[check.id];
    if (source && PLAN_LIMIT.test(facts.errors?.[source] ?? '')) return { ...check, availability: 'plan' };
    if (source && facts[source]?.available === false) return { ...check, availability: 'repository' };
    return check;
  });
  const counted = checks.filter((check) => !check.optional);
  const summary = Object.fromEntries(STATUSES.map((status) => [status, counted.filter((check) => check.status === status).length]));
  return { repo: facts.repo, collectedAt: facts.collectedAt, checks, summary, ready: summary.fail === 0 && summary.warn === 0 };
}

const MARK = { ok: '[ ok ]', fail: '[FAIL]', warn: '[warn]', info: '[info]' };
const GROUP_TITLES = { core: 'Core', analyst: 'Issue analyst: agentic workflow', report: 'Weekly report: Copilot automation', security: 'Optional: security and quality' };

export function formatReport(report) {
  const lines = [`Workshop doctor for ${report.repo ?? 'the current repository'}`];
  for (const group of Object.keys(GROUP_TITLES)) {
    const checks = report.checks.filter((check) => check.group === group);
    if (checks.length === 0) continue;
    lines.push('', GROUP_TITLES[group]);
    for (const check of checks) {
      lines.push(`  ${MARK[check.status]} ${check.title}: ${check.detail}`);
      if (check.fix && check.status !== 'ok') lines.push(`         fix: ${check.fix}`);
    }
  }
  const { ok, fail, warn } = report.summary;
  lines.push('', `${ok} ok, ${warn} to look at, ${fail} to fix (optional checks are not counted).`);
  return lines.join('\n');
}

const USAGE = `Usage: npm run doctor -- [options]

Read-only checks of the workshop repository. Nothing is changed.

Options:
  --repo owner/name  Repository to check (default: the current gh repository)
  --json             Print the report as JSON
  --strict           Exit with code 1 when a check fails
  --help             Show this help`;

export function run(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const options = parseFlags(argv, { switches: ['--json', '--strict'] });
  if (options.help) {
    log(USAGE);
    return { help: true };
  }
  const gh = createGh(deps.runner ?? defaultRunner, { apiVersion: API_VERSION });
  const facts = collectFacts(gh, { repo: options.repo, root: deps.root ?? ROOT });
  const report = evaluate(facts);
  log(options.json ? JSON.stringify(report, null, 2) : formatReport(report));
  if (options.strict && report.summary.fail > 0) process.exitCode = 1;
  return report;
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(`doctor: ${error.message}`);
    process.exitCode = 1;
  }
}
