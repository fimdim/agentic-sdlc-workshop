// GitHub access shared by the automation scripts: a gh runner and helpers for the automations REST API.

import { randomUUID } from 'node:crypto';
import { createGh as createBaseGh, defaultRunner } from '../workshop/gh.mjs';
import { API_VERSION } from './definitions.mjs';

export { defaultRunner };

export function createGh(runner) {
  return createBaseGh(runner, { apiVersion: API_VERSION });
}

export function resolveRepo(gh, options) {
  const info = JSON.parse(gh.call(['repo', 'view', ...(options.repo ? [options.repo] : []), '--json', 'nameWithOwner']));
  return info.nameWithOwner;
}

// Group membership is optional: some repositories' automation APIs answer 404 to is_tag_membership_included.
export function listAutomations(gh, repo, { tags = true } = {}) {
  const automations = [];
  for (let page = 1; ; page += 1) {
    const response = gh.api(
      'GET',
      `/agents/repos/${repo}/automations?per_page=100&page=${page}${tags ? '&is_tag_membership_included=true' : ''}`,
    );
    const items = Array.isArray(response) ? response : response?.automations;
    if (!Array.isArray(items)) {
      throw new Error(
        'Unexpected response when listing automations. The automations API may have changed; nothing was created or deleted.',
      );
    }
    automations.push(...items);
    const total = Array.isArray(response) ? undefined : response.total_count;
    if (items.length < 100 || (typeof total === 'number' && automations.length >= total)) return automations;
  }
}

export function listGroups(gh, repo) {
  const response = gh.api('GET', `/agents/repos/${repo}/automation-tags?per_page=100`);
  const tags = Array.isArray(response) ? response : response?.tags;
  if (!Array.isArray(tags)) {
    throw new Error('Unexpected response when listing automation groups. The automations API may have changed.');
  }
  return tags;
}

export function ensureGroupNamed(gh, repo, name, description, log) {
  const found = listGroups(gh, repo).find((tag) => tag.name === name);
  if (found) return found;
  const created = gh.api('POST', `/agents/repos/${repo}/automation-tags`, {
    name,
    description,
    idempotency_key: randomUUID(),
  });
  if (!created?.id) throw new Error(`Creating the automation group ${name} returned no id.`);
  log(`Created group ${name}: ${created.id}`);
  return created;
}

export function getAutomation(gh, repo, id, { tags = true } = {}) {
  return gh.api('GET', `/agents/repos/${repo}/automations/${id}${tags ? '?is_tag_membership_included=true' : ''}`);
}

// An automation belongs to at most one group, and every membership change quotes the current membership version.
export function leaveGroup(gh, repo, id, groupId) {
  const version = getAutomation(gh, repo, id)?.tag_membership_version ?? '0';
  gh.api(
    'DELETE',
    `/agents/repos/${repo}/automations/${id}/tags/${groupId}?expected_tag_membership_version=${encodeURIComponent(version)}`,
  );
}

export function joinGroup(gh, repo, id, groupId) {
  const current = getAutomation(gh, repo, id);
  const tagIds = current?.tag_ids ?? [];
  if (tagIds.includes(groupId)) return;
  for (const other of tagIds) leaveGroup(gh, repo, id, other);
  const version = (tagIds.length > 0 ? getAutomation(gh, repo, id) : current)?.tag_membership_version ?? '0';
  gh.api('PUT', `/agents/repos/${repo}/automations/${id}/tags/${groupId}`, { expected_tag_membership_version: version });
}

export function sameSet(a = [], b = []) {
  return a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');
}
