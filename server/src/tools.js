// All MCP tools. A new tool is one more read()/write()/destroy() entry.
import { z } from 'zod';
import { seg } from './forgejo.js';

const MAX = 100_000;
const str = z.string();
const opt = z.string().optional();
const num = z.number().int();
const repo = { owner: str, repo: str };
const paging = { page: num.optional(), limit: num.max(50).optional() };
const index = { ...repo, index: num.describe('Number of the issue or pull request') };
const state = z.enum(['open', 'closed', 'all']).optional();

const R = (a) => `/repos/${seg(a.owner)}/${seg(a.repo)}`;
const pick = (a, ...keys) => Object.fromEntries(keys.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

export const tools = [];
const add = (annotations) => (name, description, input, run) => tools.push({ name, description, input, run, annotations });
const read = add({ readOnlyHint: true, openWorldHint: true });
const write = add({ readOnlyHint: false, destructiveHint: false, openWorldHint: true });
const destroy = add({ readOnlyHint: false, destructiveHint: true, openWorldHint: true });

// Users and repositories
read('get_me', 'Get the signed-in Forgejo user', {}, (api) => api('GET', '/user'));
read('search_users', 'Search users', { q: str, ...paging }, (api, a) => api('GET', '/users/search', { query: a }));
read('list_my_orgs', 'List your organizations', { ...paging }, (api, a) => api('GET', '/user/orgs', { query: a }));
read('list_my_repos', 'List repositories you own or can access', { ...paging }, (api, a) => api('GET', '/user/repos', { query: a }));
read('search_repositories', 'Search repositories', { q: str, ...paging }, (api, a) => api('GET', '/repos/search', { query: a }));
read('get_repository', 'Get details of a repository', repo, (api, a) => api('GET', R(a)));
write('create_repository', 'Create a repository (for yourself or an organization)',
  { name: str, org: opt, description: opt, private: z.boolean().default(true), auto_init: z.boolean().default(true) },
  (api, a) => api('POST', a.org ? `/orgs/${seg(a.org)}/repos` : '/user/repos', { body: pick(a, 'name', 'description', 'private', 'auto_init') }));
write('fork_repository', 'Fork a repository', { ...repo, organization: opt, name: opt },
  (api, a) => api('POST', `${R(a)}/forks`, { body: pick(a, 'organization', 'name') }));

// Files
read('get_file_contents', 'Read a file or list a directory', { ...repo, path: str.default(''), ref: opt },
  async (api, a) => {
    const data = await api('GET', `${R(a)}/contents/${seg(a.path)}`, { query: { ref: a.ref } });
    if (Array.isArray(data)) return data.map(({ name, path, type, size, sha }) => ({ name, path, type, size, sha }));
    const { name, path, sha, size, content } = data;
    const buf = Buffer.from(content ?? '', 'base64');
    return { name, path, sha, size, ...(buf.includes(0) ? { binary: true } : { content: buf.toString('utf8') }) };
  });
read('get_repository_tree', 'List all file paths of a ref (use instead of code search)', { ...repo, ref: str, page: num.optional() },
  (api, a) => api('GET', `${R(a)}/git/trees/${seg(a.ref)}`, { query: { recursive: true, page: a.page } }));
write('create_or_update_file', 'Commit a single file. To change an existing file, pass the current sha from get_file_contents.',
  { ...repo, path: str, content: str, message: str, branch: opt, new_branch: opt, sha: opt },
  (api, a) => api(a.sha ? 'PUT' : 'POST', `${R(a)}/contents/${seg(a.path)}`,
    { body: { ...pick(a, 'message', 'branch', 'new_branch', 'sha'), content: b64(a.content) } }));
destroy('push_files', 'Create, update or delete several files in one commit',
  { ...repo, message: str, branch: opt, new_branch: opt,
    files: z.array(z.object({ operation: z.enum(['create', 'update', 'delete']), path: str, content: opt, sha: opt })).min(1) },
  (api, a) => api('POST', `${R(a)}/contents`, { body: { ...pick(a, 'message', 'branch', 'new_branch'),
    files: a.files.map((f) => ({ ...f, content: f.content === undefined ? undefined : b64(f.content) })) } }));
destroy('delete_file', 'Delete a file', { ...repo, path: str, message: str, sha: str, branch: opt },
  (api, a) => api('DELETE', `${R(a)}/contents/${seg(a.path)}`, { body: pick(a, 'message', 'sha', 'branch') }));

// Branches, Commits, Tags, Releases
read('list_branches', 'List branches', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/branches`, { query: pick(a, 'page', 'limit') }));
write('create_branch', 'Create a branch', { ...repo, branch: str, from: opt },
  (api, a) => api('POST', `${R(a)}/branches`, { body: { new_branch_name: a.branch, old_ref_name: a.from } }));
destroy('delete_branch', 'Delete a branch', { ...repo, branch: str },
  (api, a) => api('DELETE', `${R(a)}/branches/${seg(a.branch)}`));
read('list_commits', 'List commits', { ...repo, sha: opt, path: opt, ...paging },
  (api, a) => api('GET', `${R(a)}/commits`, { query: pick(a, 'sha', 'path', 'page', 'limit') }));
read('get_commit', 'Get a commit', { ...repo, sha: str }, (api, a) => api('GET', `${R(a)}/git/commits/${seg(a.sha)}`));
read('get_commit_diff', 'Get the diff of a commit', { ...repo, sha: str },
  (api, a) => api('GET', `${R(a)}/git/commits/${seg(a.sha)}.diff`, { text: true }));
read('get_commit_status', 'Get the CI status of a ref', { ...repo, ref: str }, (api, a) => api('GET', `${R(a)}/commits/${seg(a.ref)}/status`));
read('list_tags', 'List tags', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/tags`, { query: pick(a, 'page', 'limit') }));
read('list_releases', 'List releases', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/releases`, { query: pick(a, 'page', 'limit') }));
write('create_release', 'Create a release', { ...repo, tag_name: str, name: opt, body: opt, target_commitish: opt, draft: z.boolean().optional(), prerelease: z.boolean().optional() },
  (api, a) => api('POST', `${R(a)}/releases`, { body: pick(a, 'tag_name', 'name', 'body', 'target_commitish', 'draft', 'prerelease') }));

// Issues
read('search_issues', 'Search issues and pull requests across repositories', { q: opt, state, type: z.enum(['issues', 'pulls']).optional(), ...paging },
  (api, a) => api('GET', '/repos/issues/search', { query: a }));
read('list_issues', 'List issues of a repository', { ...repo, state, q: opt, labels: opt, ...paging },
  (api, a) => api('GET', `${R(a)}/issues`, { query: { type: 'issues', ...pick(a, 'state', 'q', 'labels', 'page', 'limit') } }));
read('get_issue', 'Read an issue', index, (api, a) => api('GET', `${R(a)}/issues/${a.index}`));
read('get_issue_comments', 'Get comments of an issue or pull request', index, (api, a) => api('GET', `${R(a)}/issues/${a.index}/comments`));
read('list_labels', 'List labels with their IDs', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/labels`, { query: pick(a, 'page', 'limit') }));
read('list_milestones', 'List milestones', { ...repo, state }, (api, a) => api('GET', `${R(a)}/milestones`, { query: pick(a, 'state') }));
write('create_issue', 'Create an issue', { ...repo, title: str, body: opt, assignees: z.array(str).optional(), labels: z.array(num).optional(), milestone: num.optional() },
  (api, a) => api('POST', `${R(a)}/issues`, { body: pick(a, 'title', 'body', 'assignees', 'labels', 'milestone') }));
destroy('update_issue', 'Edit, close or reopen an issue', { ...index, title: opt, body: opt, state: z.enum(['open', 'closed']).optional(), assignees: z.array(str).optional(), milestone: num.optional() },
  (api, a) => api('PATCH', `${R(a)}/issues/${a.index}`, { body: pick(a, 'title', 'body', 'state', 'assignees', 'milestone') }));
destroy('set_issue_labels', 'Replace the labels of an issue', { ...index, labels: z.array(num) },
  (api, a) => api('PUT', `${R(a)}/issues/${a.index}/labels`, { body: pick(a, 'labels') }));
write('add_issue_comment', 'Comment on an issue or pull request', { ...index, body: str },
  (api, a) => api('POST', `${R(a)}/issues/${a.index}/comments`, { body: pick(a, 'body') }));

// Pull Requests
read('list_pull_requests', 'List pull requests', { ...repo, state, ...paging },
  (api, a) => api('GET', `${R(a)}/pulls`, { query: pick(a, 'state', 'page', 'limit') }));
read('get_pull_request', 'Read a pull request', index, (api, a) => api('GET', `${R(a)}/pulls/${a.index}`));
read('get_pull_request_diff', 'Get the diff of a pull request', index, (api, a) => api('GET', `${R(a)}/pulls/${a.index}.diff`, { text: true }));
read('get_pull_request_files', 'List changed files of a pull request', { ...index, ...paging },
  (api, a) => api('GET', `${R(a)}/pulls/${a.index}/files`, { query: pick(a, 'page', 'limit') }));
read('get_pull_request_reviews', 'List reviews of a pull request', index, (api, a) => api('GET', `${R(a)}/pulls/${a.index}/reviews`));
read('get_review_comments', 'Get the line comments of a review', { ...index, review_id: num },
  (api, a) => api('GET', `${R(a)}/pulls/${a.index}/reviews/${a.review_id}/comments`));
write('create_pull_request', 'Open a pull request', { ...repo, title: str, head: str, base: str, body: opt },
  (api, a) => api('POST', `${R(a)}/pulls`, { body: pick(a, 'title', 'head', 'base', 'body') }));
destroy('update_pull_request', 'Edit or close a pull request', { ...index, title: opt, body: opt, base: opt, state: z.enum(['open', 'closed']).optional() },
  (api, a) => api('PATCH', `${R(a)}/pulls/${a.index}`, { body: pick(a, 'title', 'body', 'base', 'state') }));
write('create_pull_request_review', 'Submit a review, optionally with line comments',
  { ...index, event: z.enum(['APPROVED', 'REQUEST_CHANGES', 'COMMENT']), body: opt,
    comments: z.array(z.object({ path: str, body: str, new_position: num.optional(), old_position: num.optional() })).optional() },
  (api, a) => api('POST', `${R(a)}/pulls/${a.index}/reviews`, { body: pick(a, 'event', 'body', 'comments') }));
write('request_reviewers', 'Request reviewers', { ...index, reviewers: z.array(str) },
  (api, a) => api('POST', `${R(a)}/pulls/${a.index}/requested_reviewers`, { body: pick(a, 'reviewers') }));
destroy('update_pull_request_branch', 'Update the pull request branch with its base branch', index,
  (api, a) => api('POST', `${R(a)}/pulls/${a.index}/update`));
destroy('merge_pull_request', 'Merge a pull request', { ...index, method: z.enum(['merge', 'squash', 'rebase', 'rebase-merge', 'fast-forward-only']).default('merge'), title: opt, message: opt, delete_branch: z.boolean().optional() },
  (api, a) => api('POST', `${R(a)}/pulls/${a.index}/merge`, { body: { Do: a.method, MergeTitleField: a.title, MergeMessageField: a.message, delete_branch_after_merge: a.delete_branch } }));

// Actions and notifications
read('list_action_tasks', 'List Forgejo Actions runs', { ...repo, ...paging }, (api, a) => api('GET', `${R(a)}/actions/tasks`, { query: pick(a, 'page', 'limit') }));
destroy('dispatch_workflow', 'Start a workflow (workflow_dispatch)', { ...repo, workflow: str, ref: str, inputs: z.record(str, str).optional() },
  (api, a) => api('POST', `${R(a)}/actions/workflows/${seg(a.workflow)}/dispatches`, { body: pick(a, 'ref', 'inputs') }));
read('list_notifications', 'List unread notifications', { ...paging }, (api, a) => api('GET', '/notifications', { query: a }));

export function format(result) {
  const text = typeof result === 'string' ? result : JSON.stringify(result, (k, v) => (k === 'avatar_url' ? undefined : v));
  return text.length > MAX ? `${text.slice(0, MAX)}\n[truncated - use page/limit or narrower requests to read more]` : text;
}
