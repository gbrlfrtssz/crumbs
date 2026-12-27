/** The part of the GitHub API that sync uses, in memory, with its rules about private, empty and moved repositories. */
export class FakeGitHub {
  isPrivate = true; token = 'github_pat_test_only_1234'; commits: string[] = []; calls = 0
  private blobs = new Map<string, Uint8Array>(); private trees = new Map<string, Map<string, string>>(); private commitTree = new Map<string, string>(); private parent = new Map<string, string | undefined>(); private next = 0
  /** Runs just before the branch moves, to imitate another device. */
  beforeMove: (() => Promise<unknown>) | null = null
  private id(kind: string) { return `${kind}${++this.next}` }
  private save(files: Map<string, string>, parent?: string) { const tree = this.id('tree'), commit = this.id('commit'); this.trees.set(tree, files); this.commitTree.set(commit, tree); this.parent.set(commit, parent); return { tree, commit } }
  get files() { const head = this.commits.at(-1); return head ? this.trees.get(this.commitTree.get(head)!)! : new Map<string, string>() }
  text(path: string) { return new TextDecoder().decode(this.blobs.get(this.files.get(path)!)!) }
  put(path: string, text: string) { const sha = this.id('blob'); this.blobs.set(sha, new TextEncoder().encode(text)); const made = this.save(new Map(this.files).set(path, sha), this.commits.at(-1)); this.commits.push(made.commit) }

  answer = async (method: string, path: string, auth: string | undefined, body: string | undefined): Promise<{ status: number; body: string | Uint8Array }> => {
    this.calls++
    const json = (value: unknown, status = 200) => ({ status, body: JSON.stringify(value) }), data = body ? JSON.parse(body) : {}
    if (auth !== `Bearer ${this.token}`) return json({}, 401)
    if (method === 'GET' && path === '') return json({ private: this.isPrivate, default_branch: 'main' })
    const head = this.commits.at(-1)
    if (method === 'GET' && path === '/git/ref/heads/main') return head ? json({ object: { sha: head } }) : json({ message: 'Git Repository is empty.' }, 409)
    if (method === 'PUT' && path === '/contents/README.md') { if (head) return json({}, 422); this.put('README.md', atob(data.content)); return json({ commit: { sha: this.commits.at(-1) } }, 201) }
    if (!head) return json({ message: 'Git Repository is empty.' }, 409)
    const [, kind, id] = /^\/git\/(trees|blobs|commits)\/?([\w]*)/.exec(path) ?? []
    if (method === 'GET' && kind === 'trees') return json({ truncated: false, tree: [...this.trees.get(this.commitTree.get(id!)!)!].map(([file, sha]) => ({ path: file, sha, type: 'blob' })) })
    if (method === 'GET' && kind === 'blobs') return { status: 200, body: this.blobs.get(id!)! }
    if (method === 'GET' && kind === 'commits') return json({ tree: { sha: this.commitTree.get(id!) } })
    if (method === 'POST' && kind === 'blobs') { const sha = this.id('blob'); this.blobs.set(sha, Uint8Array.from(atob(data.content), char => char.charCodeAt(0))); return json({ sha }, 201) }
    if (method === 'POST' && kind === 'trees') { const sha = this.id('tree'), files = new Map(this.trees.get(data.base_tree)!); for (const item of data.tree) files.set(item.path, item.sha); this.trees.set(sha, files); return json({ sha }, 201) }
    if (method === 'POST' && kind === 'commits') { const sha = this.id('commit'); this.commitTree.set(sha, data.tree); this.parent.set(sha, data.parents[0]); return json({ sha }, 201) }
    if (method === 'PATCH' && path === '/git/refs/heads/main') { const other = this.beforeMove; this.beforeMove = null; await other?.(); if (this.parent.get(data.sha) !== this.commits.at(-1)) return json({ message: 'Update is not a fast forward' }, 422); this.commits.push(data.sha); return json({}) }
    return json({}, 404)
  }
  fetch: typeof fetch = async (input, init) => {
    const reply = await this.answer(init?.method ?? 'GET', String(input).replace(/^https:\/\/api\.github\.com\/repos\/gab\/data/, ''), (init?.headers as Record<string, string>).Authorization, init?.body as string | undefined)
    return new Response(reply.body as BodyInit, { status: reply.status })
  }
}
