// The one way the workshop scripts talk to GitHub: the gh CLI, behind a runner that tests can replace.

import { spawnSync } from 'node:child_process';

export function defaultRunner(args, input) {
  const result = spawnSync('gh', args, {
    input,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GH_NO_UPDATE_NOTIFIER: '1', GH_PROMPT_DISABLED: '1' },
  });
  if (result.error) throw result.error;
  return { code: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

// call() returns stdout and throws on failure; json() parses it; api() sends a JSON body through stdin.
export function createGh(runner = defaultRunner, { apiVersion } = {}) {
  const call = (args, input) => {
    const result = runner(args, input);
    if (result.code !== 0) {
      const output = (result.stderr || result.stdout).trim();
      const error = new Error(`gh ${args.join(' ')} failed (${result.code}): ${output}`);
      const status = /HTTP (\d{3})/.exec(output)?.[1];
      if (status) error.status = Number(status);
      throw error;
    }
    return result.stdout;
  };
  const json = (args, input) => {
    const out = call(args, input);
    return out.trim() ? JSON.parse(out) : null;
  };
  const api = (method, path, body) => {
    const args = ['api', '-X', method, '-H', 'Accept: application/vnd.github+json'];
    if (apiVersion) args.push('-H', `X-GitHub-Api-Version: ${apiVersion}`);
    args.push(path);
    if (body !== undefined) args.push('--input', '-');
    return json(args, body === undefined ? undefined : JSON.stringify(body));
  };
  return { call, json, api };
}

export const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;

// The repository a script works on: --repo, or the repository of the current folder.
export function repoInfo(gh, repo) {
  if (repo && !REPO_PATTERN.test(repo)) throw new Error(`Invalid --repo: ${repo}`);
  const info = gh.json(['repo', 'view', ...(repo ? [repo] : []), '--json', 'nameWithOwner,visibility,defaultBranchRef,url,isTemplate']);
  return {
    repo: info.nameWithOwner,
    visibility: info.visibility,
    isPrivate: info.visibility !== 'PUBLIC',
    defaultBranch: info.defaultBranchRef?.name ?? 'main',
    url: info.url,
    isTemplate: Boolean(info.isTemplate),
  };
}

export function readWorkflowApproval(gh, repo) {
  let required;
  try {
    required = gh.api('GET', `/repos/${repo}/copilot/cloud-agent/configuration`)?.require_actions_workflow_approval;
  } catch (error) {
    // The raw response can include unrelated cloud agent configuration.
    const status = error.status ? ` (HTTP ${error.status})` : '';
    throw new Error(`Copilot cloud agent settings unavailable${status}`, { cause: error });
  }
  if (typeof required !== 'boolean') throw new Error('GitHub did not report the workflow approval policy');
  return required;
}

export function requireAuth(gh) {
  // --active: an invalid, inactive stored account must not block the account gh will use.
  gh.call(['auth', 'status', '--active']);
}

// Shared by the scripts: --repo, --apply, --help and any extra flags a script declares.
export function parseFlags(argv, { values = [], switches = [] } = {}) {
  const options = {};
  const allowedValues = new Set(['--repo', ...values]);
  const allowedSwitches = new Set(['--apply', '--help', '-h', ...switches]);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (allowedValues.has(arg)) {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) throw new Error(`${arg} needs a value`);
      options[toKey(arg)] = next;
      i += 1;
    } else if (allowedSwitches.has(arg)) {
      options[toKey(arg === '-h' ? '--help' : arg)] = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (options.repo && !REPO_PATTERN.test(options.repo)) throw new Error(`Invalid --repo: ${options.repo}`);
  return options;
}

const toKey = (flag) => flag.replace(/^--/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
