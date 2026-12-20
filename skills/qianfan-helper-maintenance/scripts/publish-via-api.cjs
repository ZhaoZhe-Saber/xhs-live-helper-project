#!/usr/bin/env node
// Publish changed working-tree files as one commit through GitHub API.
// Usage (from repo root):
//   GITHUB_TOKEN=... node skills/qianfan-helper-maintenance/scripts/publish-via-api.cjs "commit message" file1 [file2 ...]
// Repo defaults to ZhaoZhe-Saber/xhs-live-helper-project; override with GITHUB_REPO=owner/repo.
// Never print the token. If GITHUB_TOKEN is unset, reads the first line from GITHUB_TOKEN_FILE.
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const [message, ...files] = process.argv.slice(2);
  if (!message || !files.length) throw Error('usage: publish-via-api.cjs <message> <file...>');
  const token = process.env.GITHUB_TOKEN || (process.env.GITHUB_TOKEN_FILE
    ? fs.readFileSync(process.env.GITHUB_TOKEN_FILE, 'utf8').trim().split(/\r?\n/)[0]
    : '');
  if (!token) throw Error('Set GITHUB_TOKEN or GITHUB_TOKEN_FILE');
  const repo = process.env.GITHUB_REPO || 'ZhaoZhe-Saber/xhs-live-helper-project';
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const api = async (method, url, body) => {
    const r = await fetch(url, { method, headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    if (!r.ok) throw Error(`${method} ${url} ${r.status} ${text.slice(0, 400)}`);
    return text ? JSON.parse(text) : null;
  };
  const ref = await api('GET', `https://api.github.com/repos/${repo}/git/ref/heads/main`);
  const parent = ref.object.sha;
  const parentCommit = await api('GET', `https://api.github.com/repos/${repo}/git/commits/${parent}`);
  const entries = [];
  for (const file of files) {
    const full = path.resolve(file);
    const content = fs.readFileSync(full);
    const blob = await api('POST', `https://api.github.com/repos/${repo}/git/blobs`, { content: content.toString('base64'), encoding: 'base64' });
    const rel = path.relative(process.cwd(), full).split(path.sep).join('/');
    entries.push({ path: rel, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const tree = await api('POST', `https://api.github.com/repos/${repo}/git/trees`, { base_tree: parentCommit.tree.sha, tree: entries });
  const commit = await api('POST', `https://api.github.com/repos/${repo}/git/commits`, { message, tree: tree.sha, parents: [parent] });
  await api('PATCH', `https://api.github.com/repos/${repo}/git/refs/heads/main`, { sha: commit.sha, force: false });
  console.log(`remote ${parent} -> ${commit.sha}`);
})().catch(e => { console.error(String(e && e.message || e)); process.exit(1); });
