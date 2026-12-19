# Moon Shard — Playtest and release checklist

All boxes initially unchecked. Record commit, browser/device, test data, actual result and evidence for each run. Existing README reports historical passes, not current verification.

## Baseline / automated
- [ ] Clean checkout npm ci and npm run build.
- [ ] Declare/configure Puppeteer test dependency and browser executable; parameterize target URL.
- [ ] Run existing playtest, bossfreezetest, bossshots and welcome tests against local/test environment; adapt welcome assertions for non-destructive profiles.
- [ ] Verify stomp, first boss swing, down-swing contact protection, knockback and no freeze during mass entity removal.
- [ ] Repeat planet entry/exit six times; verify listeners do not accumulate.
- [ ] All ten planets load; existing boss unlock graph remains intact.
- [ ] No uncaught errors during representative playthrough.

## Mobile
- [ ] Real iOS Safari (iPad/iPhone as available) and Android Chrome phone/tablet; record exact devices.
- [ ] Sign-in, creator, stationary planet picker, bag/journal and return to map without keyboard.
- [ ] Hold move while jumping and attacking with separate fingers; blast/eat/interact work.
- [ ] Cancel touches, background app, rotate, open menu: no stuck input or unintended action.
- [ ] Targets readable and reachable, safe areas respected; no unwanted page scrolling or zoom during controls.
- [ ] Desktop keyboard behavior preserved; hybrid input works.

## Exploration
- [ ] Entrances stable across visits, outside spawn/boss zones, reachable at planet gravity.
- [ ] Sword gate opens; reinforced gate gives clue before Spaceblaster and opens afterward.
- [ ] Jupiter weapon acquisition and return to Moon works with existing and new saves.
- [ ] Both rooms can be entered/exited repeatedly; return position, camera, HUD and audio restored.
- [ ] Death inside room has safe recovery; no softlock or mandatory secret for boss progression.
- [ ] Unique treasure/reward cannot be duplicated by revisits, rapid overlaps or reload.
- [ ] Journal counts and completion derive correctly; food respawns independently.

## Saves / security
- [ ] v1 fixture migration preserves hearts, orbs, inventory, character and unlocks; legacy credit capped and no invented IDs.
- [ ] Repeated boss claim does not award extra heart; migration idempotent.
- [ ] Two guest profiles on one device switch without erasure.
- [ ] Two authorized test accounts play independently on separate devices.
- [ ] Offline dirty save survives restart/reconnect; failed remote writes visible and retryable.
- [ ] Pending save cannot write into another account after switching.
- [ ] Stale revision rejected atomically; recovery choice tested.
- [ ] Guest export/import across origins; cloud reauthentication tested.
- [ ] Old client cannot overwrite migrated v2; RLS isolation verified in authorized test environment.
- [ ] No live auth test against production without approval; no unnecessary child data collection.

## Release
- [ ] Isolated Vercel preview passes representative full playthrough and device checks.
- [ ] Production migration, rollback, backup and old-site retirement plan reviewed and approved.
- [ ] No production changes until explicit approval.

## Observe Finn and Mav (optional, with adult present)
Can they discover controls without coaching? Notice clues? Understand why a gate is locked? Recover from death? Switch profiles easily? Voluntarily revisit a planet? Want to continue after a boss? Record observations without collecting unnecessary personal data. Prioritize fixes based on actual friction rather than feature count.
