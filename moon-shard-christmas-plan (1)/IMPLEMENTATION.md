# Moon Shard — Implementation coordination

## Coordinator startup
1. Read PLAN.md and the three companion specifications. Record exact commit, clean working tree and baseline build/test results. Review source discrepancies and report blockers. Do not run live auth tests without permission.
2. Agree shared contracts (input, player context, secret definitions, stable reward IDs, v2 save and migration) before parallel work. Use room-cli if available; separate branches/worktrees. Coordinator owns integration and approves contract changes.
3. Establish a vertical slice: Moon entrance → room → unique reward → journal → exit → reload; playable by keyboard and touch. Then expand.

| Workstream | Ownership | Deliverable / dependencies |
|---|---|---|
| A Coordinator | src/scenes/Planet.ts, entities/Player.ts, main.ts, new session contracts; integration | Baseline, shared contracts, actor-aware scene hooks, integration; coordinate HUD/StarMap edits with B/D |
| B Mobile | src/input/, touch UI, GameOverlay.tsx, index.html, responsive menu adapters | Expanded input contract; full multitouch gameplay and accessible navigation |
| C Exploration | terrain.ts, content.ts, content/planets/, new room system/assets | Secret schema and reward contract; deterministic entrances, authored rooms, sword/blaster gates |
| D Progression | save.ts, supabase.ts, SignIn.ts, journal/inventory components | v2 migration, stable rewards, profile isolation, sync/revision handling; coordinate overlay and HUD hooks |
| E Infrastructure | vite.config.ts, package files, CI/deployment configuration | Reproducible build/test dependencies, isolated preview plan, guest migration and old-client guard; approval before deployment |
| F QA | scripts/, fixtures, test reports | Independent baseline, regression and acceptance testing; no production mutations |

## Integration rules
Only A edits Planet.ts; other sessions request explicit integration hooks. B owns GameOverlay; D supplies components/selectors. A arbitrates shared HUD, StarMap and settings changes. E owns package manifests; QA requests dependencies. No simultaneous uncoordinated edits to shared files. Each PR records contract changes, tests run, known limitations and rollback considerations. No broad unrelated refactors.

## Milestones and gates
- Baseline: clean build, current desktop guest playthrough, record existing failures.
- Contract freeze: types and migration fixtures reviewed; workstreams can branch.
- Vertical slice: touch/keyboard room entry, reward, journal, exit, persistence; no freeze or listener leak.
- Feature complete: two rooms, ability return path, profile switching, existing worlds intact.
- Release candidate: PLAYTEST.md essential criteria pass; real devices tested; production policies and migration approved. Feature freeze Dec 23; Dec 24 reserved for fixes.

## Room message format
`[workstream] status | branch/commit | files owned | interface changes | tests/results | blockers | next step`. Report failures, do not claim unexecuted tests pass. Coordinator resolves cross-workstream conflicts before merging. If room-cli unavailable, use branch PR descriptions or a shared status log.

## Approval boundaries
Read-only planning is not approval to modify production, deploy, create real accounts, change database policies or retire GitHub Pages. Obtain explicit approval for those operations. Keep existing production available until migration is validated. Proposed schedule is contingent on baseline and device access.
