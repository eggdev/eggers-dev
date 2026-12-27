/** Runs `git` in `root`, and gives its output, or null when it fails. */
async function git(root: string, ...args: string[]) {
  const proc = Bun.spawn(['git', '-C', root, ...args], { stdout: 'pipe', stderr: 'ignore' });
  const out = await new Response(proc.stdout).text();
  return (await proc.exited) === 0 ? out : null;
}

/** Runs git with these arguments, and gives its output, or null when it fails. */
export type Git = (args: string[]) => Promise<string | null>;

/**
 * Whether `commit` is still the template's starter, from positive evidence
 * only: the root commit that `gh repo create --template` made, in a full
 * clone (a shallow clone's boundary commit has no parent either), with
 * KICKOFF.md and no install manifest. Kickoff's first pull request replaces
 * the notes example against it. Any other commit keeps every hold.
 */
export async function isStarter(run: Git, commit: string) {
  const [shallow, sha, roots] = await Promise.all([
    run(['rev-parse', '--is-shallow-repository']),
    run(['rev-parse', '--verify', '--quiet', `${commit}^{commit}`]),
    run(['rev-list', '--max-parents=0', commit]),
  ]);
  const root =
    shallow?.trim() === 'false' &&
    Boolean(sha?.trim()) &&
    (roots ?? '').split('\n').includes(sha?.trim() ?? '');
  return (
    root &&
    (await run(['show', `${commit}:KICKOFF.md`])) !== null &&
    (await run(['show', `${commit}:.template-install/manifest.json`])) === null
  );
}

/** `isStarter` for a commit of the checkout at `root`. */
export const starterAt = (root: string, commit: string) =>
  isStarter((args) => git(root, ...args), commit);
