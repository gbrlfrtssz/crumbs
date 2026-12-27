// A private GitHub repository as the shared copy. Only this file knows about GitHub.
// Every save is one commit, so GitHub also keeps the history of the library.
export interface RemoteHead { commit: string; files: Map<string, string> }
export interface RemoteFile { path: string; content: Uint8Array | string }
/** Someone else saved first. Read again and retry. */
export class MovedError extends Error {}

const encode = (data: Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data, parts: string[] = []
  for (let index = 0; index < bytes.length; index += 24_576) parts.push(btoa(String.fromCharCode(...bytes.subarray(index, index + 24_576))))
  return parts.join('')
}
export const readRepoName = (text: string) => text.trim().replace(/^https:\/\/github\.com\//, '').replace(/(?:\.git)?\/?$/, '').match(/^[\w.-]+\/[\w.-]+$/)?.[0] ?? null

export class GitHubRemote {
  private branch = 'main'
  constructor(private readonly repo: string, private readonly token: string, private readonly send: typeof fetch = (...args) => fetch(...args)) {}

  private async call(path: string, init: RequestInit = {}, accept = 'application/vnd.github+json') {
    let response: Response
    try {
      // GitHub lets browsers reuse an answer for a minute, which would hide a new save.
      response = await this.send(`https://api.github.com/repos/${this.repo}${path}`, { ...init, cache: 'no-store', headers: { Accept: accept, Authorization: `Bearer ${this.token}` } })
    } catch { throw new Error('GitHub could not be reached. Your library is safe here, and Crumbs tries again later.') }
    if (response.status === 401) throw new Error('GitHub did not accept the key. It may have expired. Make a new one and connect again.')
    if (response.status === 403 || response.status === 429) throw new Error('GitHub refused. The key needs read and write access to Contents, or its hourly limit was reached.')
    return response
  }
  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await this.call(path, init)
    if (!response.ok) throw new Error(`GitHub answered with an error (${response.status}).`)
    return response.json() as Promise<T>
  }

  /** Refuses anything that is not private: recipes and notes must not end up in public. */
  async check() {
    const response = await this.call('')
    if (response.status === 404) throw new Error('That repository was not found. Check the name, and that the key includes this repository.')
    if (!response.ok) throw new Error(`GitHub answered with an error (${response.status}).`)
    const repo = await response.json() as { private: boolean; default_branch: string }
    if (repo.private !== true) throw new Error('This repository is public, so anyone could read your library. Make it private or use another one.')
    this.branch = repo.default_branch
  }
  async head(): Promise<RemoteHead | null> {
    const response = await this.call(`/git/ref/heads/${this.branch}`)
    // An empty repository has no branch yet.
    if (response.status === 404 || response.status === 409) return null
    if (!response.ok) throw new Error(`GitHub answered with an error (${response.status}).`)
    const commit = (await response.json() as { object: { sha: string } }).object.sha
    const tree = await this.json<{ truncated: boolean; tree: { path: string; sha: string; type: string }[] }>(`/git/trees/${commit}?recursive=1`)
    if (tree.truncated) throw new Error('The repository has too many files. Use one that only holds Crumbs.')
    return { commit, files: new Map(tree.tree.filter(item => item.type === 'blob').map(item => [item.path, item.sha])) }
  }
  async read(sha: string): Promise<ArrayBuffer> {
    const response = await this.call(`/git/blobs/${sha}`, {}, 'application/vnd.github.raw+json')
    if (!response.ok) throw new Error(`GitHub answered with an error (${response.status}).`)
    return response.arrayBuffer()
  }
  /** One commit on top of the copy that was read. If it moved in the meantime, nothing is written. */
  async write(head: RemoteHead | null, files: readonly RemoteFile[], message: string): Promise<string> {
    let parent = head?.commit
    if (!parent) {
      const first = await this.call('/contents/README.md', { method: 'PUT', body: JSON.stringify({ message: 'Start', content: encode('# Crumbs library\n\nSaved by the Crumbs app. Keep this repository private and do not edit the files by hand.\n') }) })
      if (first.status === 409 || first.status === 422) throw new MovedError('The repository changed.')
      if (!first.ok) throw new Error(`GitHub answered with an error (${first.status}).`)
      parent = (await first.json() as { commit: { sha: string } }).commit.sha
    }
    const tree: object[] = []
    for (const file of files) {
      const { sha } = await this.json<{ sha: string }>('/git/blobs', { method: 'POST', body: JSON.stringify({ content: encode(file.content), encoding: 'base64' }) })
      tree.push({ path: file.path, mode: '100644', type: 'blob', sha })
    }
    const base = await this.json<{ tree: { sha: string } }>(`/git/commits/${parent}`)
    const next = await this.json<{ sha: string }>('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree }) })
    const commit = await this.json<{ sha: string }>('/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: next.sha, parents: [parent] }) })
    const moved = await this.call(`/git/refs/heads/${this.branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) })
    if (moved.status === 422 || moved.status === 409) throw new MovedError('Another device saved first.')
    if (!moved.ok) throw new Error(`GitHub answered with an error (${moved.status}).`)
    return commit.sha
  }
}
