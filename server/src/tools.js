// Alle MCP-Tools. Neues Tool = ein weiterer read()/write()/destroy()-Eintrag.
import { z } from 'zod';
import { seg } from './forgejo.js';

const MAX = 100_000;
const str = z.string();
const opt = z.string().optional();
const num = z.number().int();
const repo = { owner: str, repo: str };
const paging = { page: num.optional(), limit: num.max(50).optional() };
const index = { ...repo, index: num.describe('Nummer des Issues oder Pull Requests') };
const state = z.enum(['open', 'closed', 'all']).optional();

const R = (a) => `/repos/${seg(a.owner)}/${seg(a.repo)}`;
const pick = (a, ...keys) => Object.fromEntries(keys.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

export const tools = [];
const add = (annotations) => (name, description, input, run) => tools.push({ name, description, input, run, annotations });
const read = add({ readOnlyHint: true, openWorldHint: true });
const write = add({ readOnlyHint: false, destructiveHint: false, openWorldHint: true });
const destroy = add({ readOnlyHint: false, destructiveHint: true, openWorldHint: true });

// Benutzer und Repositories
read('get_me', 'Angemeldeter Forgejo-Benutzer', {}, (api) => api('GET', '/user'));
read('search_users', 'Benutzer suchen', { q: str, ...paging }, (api, a) => api('GET', '/users/search', { query: a }));
read('list_my_orgs', 'Eigene Organisationen', { ...paging }, (api, a) => api('GET', '/user/orgs', { query: a }));
read('list_my_repos', 'Eigene und zugängliche Repositories', { ...paging }, (api, a) => api('GET', '/user/repos', { query: a }));
read('search_repositories', 'Repositories suchen', { q: str, ...paging }, (api, a) => api('GET', '/repos/search', { query: a }));
read('get_repository', 'Details zu einem Repository', repo, (api, a) => api('GET', R(a)));
write('create_repository', 'Repository anlegen (für sich oder eine Organisation)',
  { name: str, org: opt, description: opt, private: z.boolean().default(true), auto_init: z.boolean().default(true) },
  (api, a) => api('POST', a.org ? `/orgs/${seg(a.org)}/repos` : '/user/repos', { body: pick(a, 'name', 'description', 'private', 'auto_init') }));
write('fork_repository', 'Repository forken', { ...repo, organization: opt, name: opt },
  (api, a) => api('POST', `${R(a)}/forks`, { body: pick(a, 'organization', 'name') }));

// Dateien
read('get_file_contents', 'Datei lesen oder Verzeichnis auflisten', { ...repo, path: str.default(''), ref: opt },
  async (api, a) => {
    const data = await api('GET', `${R(a)}/contents/${seg(a.path)}`, { query: { ref: a.ref } });
    if (Array.isArray(data)) return data.map(({ name, path, type, size, sha }) => ({ name, path, type, size, sha }));
    const { name, path, sha, size, content } = data;
    const buf = Buffer.from(content ?? '', 'base64');
    return { name, path, sha, size, ...(buf.includes(0) ? { binary: true } : { content: buf.toString('utf8') }) };
  });
read('get_repository_tree', 'Alle Dateipfade eines Refs auflisten (ersetzt die fehlende Code-Suche)', { ...repo, ref: str, page: num.optional() },
  (api, a) => api('GET', `${R(a)}/git/trees/${seg(a.ref)}`, { query: { recursive: true, page: a.page } }));
write('create_or_update_file', 'Eine Datei committen. Zum Ändern die aktuelle sha aus get_file_contents angeben.',
  { ...repo, path: str, content: str, message: str, branch: opt, new_branch: opt, sha: opt },
  (api, a) => api(a.sha ? 'PUT' : 'POST', `${R(a)}/contents/${seg(a.path)}`,
    { body: { ...pick(a, 'message', 'branch', 'new_branch', 'sha'), content: b64(a.content) } }));
destroy('push_files', 'Mehrere Dateien in einem Commit anlegen, ändern oder löschen',
  { ...repo, message: str, branch: opt, new_branch: opt,
    files: z.array(z.object({ operation: z.enum(['create', 'update', 'delete']), path: str, content: opt, sha: opt })).min(1) },
  (api, a) => api('POST', `${R(a)}/contents`, { body: { ...pick(a, 'message', 'branch', 'new_branch'),
    files: a.files.map((f) => ({ ...f, content: f.content === undefined ? undefined : b64(f.content) })) } }));
destroy('delete_file', 'Datei löschen', { ...repo, path: str, message: str, sha: str, branch: opt },
  (api, a) => api('DELETE', `${R(a)}/contents/${seg(a.path)}`, { body: pick(a, 'message', 'sha', 'branch') }));

// Branches, Commits, Tags, Releases
read('list_branches', 'Branches auflisten', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/branches`, { query: pick(a, 'page', 'limit') }));
write('create_branch', 'Branch anlegen', { ...repo, branch: str, from: opt },
  (api, a) => api('POST', `${R(a)}/branches`, { body: { new_branch_name: a.branch, old_ref_name: a.from } }));
destroy('delete_branch', 'Branch löschen', { ...repo, branch: str },
  (api, a) => api('DELETE', `${R(a)}/branches/${seg(a.branch)}`));
read('list_commits', 'Commits auflisten', { ...repo, sha: opt, path: opt, ...paging },
  (api, a) => api('GET', `${R(a)}/commits`, { query: pick(a, 'sha', 'path', 'page', 'limit') }));
read('get_commit', 'Einen Commit anzeigen', { ...repo, sha: str }, (api, a) => api('GET', `${R(a)}/git/commits/${seg(a.sha)}`));
read('get_commit_diff', 'Diff eines Commits', { ...repo, sha: str },
  (api, a) => api('GET', `${R(a)}/git/commits/${seg(a.sha)}.diff`, { text: true }));
read('get_commit_status', 'CI-Status eines Refs', { ...repo, ref: str }, (api, a) => api('GET', `${R(a)}/commits/${seg(a.ref)}/status`));
read('list_tags', 'Tags auflisten', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/tags`, { query: pick(a, 'page', 'limit') }));
read('list_releases', 'Releases auflisten', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/releases`, { query: pick(a, 'page', 'limit') }));
write('create_release', 'Release anlegen', { ...repo, tag_name: str, name: opt, body: opt, target_commitish: opt, draft: z.boolean().optional(), prerelease: z.boolean().optional() },
  (api, a) => api('POST', `${R(a)}/releases`, { body: pick(a, 'tag_name', 'name', 'body', 'target_commitish', 'draft', 'prerelease') }));

// Issues
read('search_issues', 'Issues und PRs über alle Repositories suchen', { q: opt, state, type: z.enum(['issues', 'pulls']).optional(), ...paging },
  (api, a) => api('GET', '/repos/issues/search', { query: a }));
read('list_issues', 'Issues eines Repositories', { ...repo, state, q: opt, labels: opt, ...paging },
  (api, a) => api('GET', `${R(a)}/issues`, { query: { type: 'issues', ...pick(a, 'state', 'q', 'labels', 'page', 'limit') } }));
read('get_issue', 'Issue lesen', index, (api, a) => api('GET', `${R(a)}/issues/${a.index}`));
read('get_issue_comments', 'Kommentare eines Issues oder PRs', index, (api, a) => api('GET', `${R(a)}/issues/${a.index}/comments`));
read('list_labels', 'Labels mit IDs', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/labels`, { query: pick(a, 'page', 'limit') }));
read('list_milestones', 'Meilensteine', { ...repo, state }, (api, a) => api('GET', `${R(a)}/milestones`, { query: pick(a, 'state') }));
write('create_issue', 'Issue anlegen', { ...repo, title: str, body: opt, assignees: z.array(str).optional(), labels: z.array(num).optional(), milestone: num.optional() },
  (api, a) => api('POST', `${R(a)}/issues`, { body: pick(a, 'title', 'body', 'assignees', 'labels', 'milestone') }));
destroy('update_issue', 'Issue ändern, schließen oder wieder öffnen', { ...index, title: opt, body: opt, state: z.enum(['open', 'closed']).optional(), assignees: z.array(str).optional(), milestone: num.optional() },
  (api, a) => api('PATCH', `${R(a)}/issues/${a.index}`, { body: pick(a, 'title', 'body', 'state', 'assignees', 'milestone') }));
destroy('set_issue_labels', 'Labels eines Issues ersetzen', { ...index, labels: z.array(num) },
  (api, a) => api('PUT', `${R(a)}/issues/${a.index}/labels`, { body: pick(a, 'labels') }));
write('add_issue_comment', 'Kommentar zu Issue oder PR schreiben', { ...index, body: str },
  (api, a) => api('POST', `${R(a)}/issues/${a.index}/comments`, { body: pick(a, 'body') }));

// Pull Requests
read('list_pull_requests', 'Pull Requests auflisten', { ...repo, state, ...paging },
  (api, a) => api('GET', `${R(a)}/pulls`, { query: pick(a, 'state', 'page', 'limit') }));
read('get_pull_request', 'Pull Request lesen', index, (api, a) => api('GET', `${R(a)}/pulls/${a.index}`));
read('get_pull_request_diff', 'Diff eines PRs', index, (api, a) => api('GET', `${R(a)}/pulls/${a.index}.diff`, { text: true }));
read('get_pull_request_files', 'Geänderte Dateien eines PRs', { ...index, ...paging },
  (api, a) => api('GET', `${R(a)}/pulls/${a.index}/files`, { query: pick(a, 'page', 'limit') }));
read('get_pull_request_reviews', 'Reviews eines PRs', index, (api, a) => api('GET', `${R(a)}/pulls/${a.index}/reviews`));
read('get_review_comments', 'Zeilenkommentare eines Reviews', { ...index, review_id: num },
  (api, a) => api('GET', `${R(a)}/pulls/${a.index}/reviews/${a.review_id}/comments`));
write('create_pull_request', 'Pull Request anlegen', { ...repo, title: str, head: str, base: str, body: opt },
  (api, a) => api('POST', `${R(a)}/pulls`, { body: pick(a, 'title', 'head', 'base', 'body') }));
destroy('update_pull_request', 'Pull Request ändern oder schließen', { ...index, title: opt, body: opt, base: opt, state: z.enum(['open', 'closed']).optional() },
  (api, a) => api('PATCH', `${R(a)}/pulls/${a.index}`, { body: pick(a, 'title', 'body', 'base', 'state') }));
write('create_pull_request_review', 'Review abgeben, optional mit Zeilenkommentaren',
  { ...index, event: z.enum(['APPROVED', 'REQUEST_CHANGES', 'COMMENT']), body: opt,
    comments: z.array(z.object({ path: str, body: str, new_position: num.optional(), old_position: num.optional() })).optional() },
  (api, a) => api('POST', `${R(a)}/pulls/${a.index}/reviews`, { body: pick(a, 'event', 'body', 'comments') }));
write('request_reviewers', 'Reviewer anfragen', { ...index, reviewers: z.array(str) },
  (api, a) => api('POST', `${R(a)}/pulls/${a.index}/requested_reviewers`, { body: pick(a, 'reviewers') }));
destroy('update_pull_request_branch', 'PR-Branch mit dem Ziel-Branch aktualisieren', index,
  (api, a) => api('POST', `${R(a)}/pulls/${a.index}/update`));
destroy('merge_pull_request', 'Pull Request mergen', { ...index, method: z.enum(['merge', 'squash', 'rebase', 'rebase-merge', 'fast-forward-only']).default('merge'), title: opt, message: opt, delete_branch: z.boolean().optional() },
  (api, a) => api('POST', `${R(a)}/pulls/${a.index}/merge`, { body: { Do: a.method, MergeTitleField: a.title, MergeMessageField: a.message, delete_branch_after_merge: a.delete_branch } }));

// Actions und Benachrichtigungen
read('list_action_tasks', 'Läufe von Forgejo Actions', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/actions/tasks`, { query: pick(a, 'page', 'limit') }));
destroy('dispatch_workflow', 'Workflow (workflow_dispatch) starten', { ...repo, workflow: str, ref: str, inputs: z.record(str, str).optional() },
  (api, a) => api('POST', `${R(a)}/actions/workflows/${seg(a.workflow)}/dispatches`, { body: pick(a, 'ref', 'inputs') }));
read('list_notifications', 'Ungelesene Benachrichtigungen', { ...paging }, (api, a) => api('GET', '/notifications', { query: a }));

export function format(result) {
  const text = typeof result === 'string' ? result : JSON.stringify(result, (k, v) => (k === 'avatar_url' ? undefined : v));
  return text.length > MAX ? `${text.slice(0, MAX)}\n[gekürzt – mit page/limit oder gezielteren Abfragen weiterlesen]` : text;
}
