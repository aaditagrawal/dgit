# Download checks

TLA-ts checks ten safety properties across three finite models. Eight failed before the fixes. A counterexample is a path to a failing state, so several traces can have the same cause.

## Reproduce the searches

Use Node 26, Bun 1.4.4, Git and GNU tar. From the PR branch, run:

```sh
git worktree add --detach ../dgit-before ec6bc06281204c0f0d9ace0dc354fdbe95fd86ce
(cd ../dgit-before && bun install --frozen-lockfile && npx --yes tla@0.0.22 'verification/*.tla.ts' -frame -strictThrows -continue -noTE)
# Expected exit 12 above, 0 below.
bun install --frozen-lockfile
npx --yes tla@0.0.22 'verification/*.tla.ts' -frame -strictThrows -continue -noTE
bun run test
```

`ec6bc06` is the instrumented baseline: it extracts the existing link and checkout decisions from `cee2e41` without fixing them. TLA-ts cannot execute the host `URL` constructor (exit 75) or call an exported async function. The link model supplies URL fields to the actual `parseRepoLocation`. The checkout model calls the actual `planCheckout` and models Git and filesystem operations at their await boundaries. The workspace model abstracts the allocator and cleanup. Only the file dispatch and workspace allocation abstractions change with their implementations; the invariants and action domains stay the same.

| Model | Bounds | Before: generated / distinct / depth | After: generated / distinct / depth |
| --- | --- | --- | --- |
| `links.tla.ts` | 7 link forms × 2 ports × 3 endings × 2 nesting choices | 85 / 85 / 2 | 85 / 85 / 2 |
| `checkout.tla.ts` | 1 request, 4 selections, 2 refs, both history modes, clone success or failure | 77 / 77 / 5 | 77 / 77 / 5 |
| `workspaces.tla.ts` | 2 tabs, 1 clone each, 2 clock values, both start and cleanup orders | 33 / 16 / 5 | 41 / 25 / 5 |

All queues drained. The fixed workspace model retains the start time even after cleanup to make same-tick schedules visible. `-continue` reports the first broken invariant at each failing state and continues exploring. The 99 reports below include later states where a violation persists. The checkout root and missing-path checks passed in both runs.

## Trace map

`ProgramCode` line numbers refer to generated TLA+. Use these action names and original source lines at `cee2e41` instead. Link examples use `https://git.example/org/project` unless noted.

| Invariant (reports) | Steps from the initial state | Original source under `src/` |
| --- | --- | --- |
| `correctName` (22) | 1. Open `.git/` or `/tree/release`. 2. Get `project.git` or `release` as the name. The former also produces `.git.git`. | `lib/parse-url.ts:12–15,57–71` |
| `correctRemote` (23) | 1. Open `?tab=readme#top` or a `:8443` blob link. 2. The suffix lands after the fragment or the port disappears. | `lib/parse-url.ts:52–55,70–72` |
| `correctPath` (12) | 1. Open `/org/team/project/-/tree/release/my%20dir/lib`. 2. The two-component pattern misses the subgroup, returning no selection. | `lib/parse-url.ts:12–15,43–50` |
| `correctRef` (15) | 1. Open `/blob/release/README.md`. 2. The parser drops `release`. | `lib/parse-url.ts:12–15,43–50,74` |
| `correctCheckout` (22) | 1. Start `docs` on `release`. 2. Clone succeeds on default `main` because the request omits the ref. | `hooks/use-clone.ts:103–112`, `lib/git.ts:48–55` |
| `readableSelection` (2) | 1. Select `docs/guide` on `main`. 2. Clone succeeds. 3. Stat finds a file. 4. Collection calls `readdir` and gets `ENOTDIR`. | `lib/git.ts:65–76,95` |
| `correctHistory` (1) | 1. Request the whole repository with full history. 2. Clone fetches one branch. 3. Stat finds `/repo`. 4. Collection skips `.git`. | `lib/git.ts:54–55,70–76,98` |
| `isolatedStores` (2) | 1. Tab 0 starts at tick 0. 2. Before cleanup, tab 1 starts at tick 0. Both open `dgit-0`. Tick 1 has the same collision. | `lib/git.ts:41–43,78–79` |

## Replay against the original application

In a clean worktree of the PR, run the same final tests against the original production files. The test fixture serves `git upload-pack` locally through a fetch stub and uses LightningFS with an in-memory IndexedDB. The full-history test extracts the TAR.GZ and checks both `git log` and `origin/main`.

```sh
git worktree add --detach ../dgit-original cee2e41cc1859b49f8bff9b363d780bb23860736
git archive HEAD package.json bun.lock src/lib/git.test.ts src/lib/parse-url.test.ts src/hooks/use-clone.test.ts | tar -x -C ../dgit-original
(cd ../dgit-original && bun install --frozen-lockfile && bun run test)
# Original: 20 failed, 9 passed. PR: 29 passed.
```

## Limits

The models assume valid host URL fields, a default branch named `main`, existing refs, a fixed regular-file tree and fresh UUIDs in a secure context. A selected path is a snapshot even with full history enabled: including `.git` would include unrelated files. Branch names containing `/` must encode it as `%2F`; resolving ambiguous unescaped links would require remote ref discovery.

These checks do not cover arbitrary repository shapes, symlinks, UUID collisions, browser storage failures, live proxies, Git transport, compression internals, React scheduling, theme or animation. No fairness, termination or liveness guarantee is claimed. The Git fixture, hook and archive tests exercise some of these boundaries separately.
