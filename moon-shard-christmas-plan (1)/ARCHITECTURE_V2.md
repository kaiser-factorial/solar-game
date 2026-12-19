# Moon Shard — Architecture v2

**Status:** Proposed contracts; coordinator validates and approves before parallel implementation.

## Retain
Phaser 3, TypeScript, Vite, React/Puxel, Supabase, JSON planet definitions, seeded terrain, existing boss progression and physics. Avoid engine rewrite or speculative networking.

## Input contract
Extend src/input/types.ts with `blast` and `eat` alongside existing moveX, aimX, aimY, jump, attack, interact. Separate UI commands: inventory, journal, pause, toggleSound. Movement is continuous; discrete presses are queued and consumed once. Route existing F/B/I/M listeners through shared commands, preserving keyboard behavior. Touch uses independent pointer IDs and capture, clears state on cancellation, blur, orientation, menu and scene transitions. No stuck movement or duplicate actions. Use real CSS-pixel targets (48–56px), safe areas and responsive viewport; avoid blindly scaling touch UI with 960×540 canvas. Stationary planet picker supplements orbital map. Preserve keyboard on hybrid devices. Gamepad optional.

## Player/session boundary
Proposed `PlayerContext { id, character, progress, input }`; session owns a local participant and world runtime. Start with exactly one player. Inject health/progress operations into Player instead of importing global save state. Actor IDs on pickup/attack/reward events; separate transient enemies, projectiles and collision state from persistent profile progress. Keep single camera and enemy targeting for now; no network protocol, lobby, deterministic lockstep or split screen. Seeded terrain alone does not make physics deterministic.

## Hybrid world design
Current terrain is solid column geometry; do not carve arbitrary underground spaces into it for this release. Keep original terrain and original RNG consumption for existing pickup placements. Use separate seeded streams for new entrances and content. Reserve safe entrance locations outside spawn/boss zones; validate collision clearance and reachability. Use small authored chamber tile grids with explicit entry/exit, platforms, rewards and optional enemies. Suspend overworld simulation during room visit; restore safe return position, camera, HUD, audio and input on exit. Avoid duplicated listeners or rewards on repeated transitions. If scene suspension is impractical, coordinator may use a reusable level scene with explicit restoration contract.

Proposed content contract:
```ts
type AbilityId = 'sword' | 'spaceblaster';
interface SecretDef {
  id: string; roomId: string;
  anchor: { column: number };
  entrance: 'cracked-wall' | 'hidden-door' | 'buried-hatch';
  requires?: { ability: AbilityId };
  clue: string; rewardId: string;
}
```
Validate unique IDs, references, entrance positions and ability dependency graph. Sword is innate; Spaceblaster ownership derives from existing inventory. Gate collision and projectile handling must not destroy projectiles before gate interaction. Keep existing slash-before-contact ordering and safe snapshot iteration.

## Progress and persistence
Versioned v2 save with existing fields preserved; per-planet stable collectedIds, discoveredSecrets, completedSecrets, openedEntrances and legacyTreasureCredit. IDs such as `moon:treasure:001` are independent of item type. Claim operations idempotent, including boss heart award. Journal derives progress; spendable inventory separate from discovery history. For legacy counts with no identities, preserve capped credit and explicitly label it; use max(legacy credit, unique count) for original treasure completion to avoid double counting, and allow all original pickups to be discovered. Preserve prior completion credit, do not fabricate IDs. Validate malformed saves and retain backup before migration.

Local profiles use stable IDs and separate storage; migrate old single guest slot non-destructively. Cloud writes capture immutable snapshot and authenticated user ID, serialize pending writes, check returned errors and cancel/flush safely on account switch. Keep local dirty state offline. Use atomic revision/CAS on cloud writes, reject stale updates and present recovery choice; never blindly merge consumables or health. A database migration/RPC and policy verification require explicit approval. Test against isolated backend. Existing public four-digit PIN scheme is weak; parent-managed stronger credentials recommended with compatibility plan, no forced lockout. Do not expose secrets or use service-role keys in frontend.

## Hosting
Vercel static Vite, npm ci, npm run build, dist, Node 22, VITE_SUPABASE_URL/KEY (publishable key only). Preview with isolated backend. Existing GitHub Pages origin cannot share localStorage/auth session; guest export/import and reauthentication needed. Prevent old clients overwriting v2 (server version guard or coordinated retirement). Preserve rollback and backups. No production deployment or database mutation until approved.

## Source references
https://github.com/kaiser-factorial/solar-game/tree/main/src ; key files Planet.ts, Player.ts, input/types.ts, input/manager.ts, systems/terrain.ts, systems/save.ts, lib/supabase.ts, react/GameOverlay.tsx, scenes/HUD.ts, scenes/StarMap.ts. All contracts above are proposals, not implemented features.
