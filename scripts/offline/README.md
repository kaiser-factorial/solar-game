# Moon Shard offline smoke tests

Use Node 22, npm, the `dev` launcher and an installed Chromium or Chrome. The pinned `puppeteer-core` dependency does not install a browser. Run in a clean worktree without local env files. Never point this runner at an authenticated game or a hosted preview.

In one terminal at the repo root, use an unused loopback port and a disposable static preview directory. The build defaults to offline. The example uses cached npm packages and a clean environment to keep other workstation settings out of the run. If the cache is empty, complete a normal dependency install before offline testing. Keep the launcher in the foreground.

```sh
(
  set -eu
  npm_config_update_notifier=false npm ci --offline --no-audit --no-fund
  npm test
  qa=$(mktemp -d)
  echo "Temporary QA directory is $qa"
  env -i HOME="$HOME" PATH="$PATH" TMPDIR="$qa" npm_config_offline=true npm_config_update_notifier=false \
    npm run build -- --outDir "$qa/dist"
  if grep -rEl 'supabase[.]co|sb_publishable_|VITE_MISTRAL' "$qa/dist"
  then
    echo 'Check the build environment before testing.'
    exit 1
  fi
  ln -s "$PWD/node_modules" "$qa/node_modules"
  printf '%s\n' '{"name":"moon-checks","private":true,"scripts":{"dev":"vite preview"},"devDependencies":{"vite":"6"}}' > "$qa/package.json"
  cd "$qa"
  env -i HOME="$HOME" PATH="$PATH" TMPDIR="$qa" XDG_STATE_HOME="$qa/state" \
    npm_config_offline=true npm_config_update_notifier=false dev start --port 5198 --yes
)
```

After `dev` reports HTTP 200, run in a second terminal at the repo root.

```sh
npm_config_offline=true npm_config_update_notifier=false MOON_QA_URL=http://localhost:5198/index.html npm run test:offline
```

Set `MOON_CHROME` to an absolute executable path if auto-detection misses your browser. For a restricted Mac environment with Chrome Headless Shell, `MOON_SINGLE_PROCESS=1` enables the single-process software rendering fallback. Reserve it for the trusted local build. Stop the foreground launcher with Ctrl-C and discard only the temporary directory it printed.

The browser run expects 27 passing cases in a Chromium browser with the Fullscreen API enabled.

| Script | Cases | Coverage and limits |
|---|---:|---|
| `run.mjs` | 3 | Desktop and touch guest creation, suit selection, reload and landing. A separate synthetic v1 scout revisits Earth and the Moon. The test stages the long walks to the arena and rocket. Real controls cross the encounter threshold. |
| `save-recovery.mjs` | 2 | Reject a write to a disposable profile during a Jupiter weapon or Moon treasure pickup. Check that the pickup remains, restore storage, collect once and reload. Positions are staged. |
| `exploration.mjs` | 2 | Revisit a stone, swing at a gate, climb both rooms with real input, open the journal, check the sleeping planet, leave and return after reload. The phone case uses three concurrent contacts and a synthetic Spaceblaster. The approach to each door is staged. |
| `touch.mjs` | 1 | At 568 × 320, check the rocket hint and guest spawn with the crossing shortcut present, simulate a visibility change while moving and again in the journal. Check reach, facing and touch captions on both sides of a chamber visit. |
| `pause.mjs` | 1 | At 568 × 255, open Pause and switch tabs with another finger on Right. Verify the frozen clock, ten distinct snack icons, selective eating, Resume, keyboard shortcuts and tab focus. |
| `display.mjs` | 3 | Enter fullscreen on the document root, check all 16 creator targets and a long name for overlap at 568 × 255 and 640 × 360 and the map at 320 × 568, test Settings and sound, turn to landscape, simulate a rejected request and resume. Verify that an unsupported device can play without the button. Check Back, Save files and Continue with an existing profile, conflicting taps, storage denial and selection retry. |
| `bosses.mjs` | 1 | A fresh 844 × 390 touch guest misses, pauses, counters and wins both fights with the sword. Reload verifies both shards. Arena approach and shield range are staged. Late movement releases that overshoot are logged and repositioned. |
| `ganymede.mjs` | 1 | A 667 × 375 synthetic touch guest fires before and after Ganymede wakes. Check that two hits leave a visible, physical boss and a spent bolt disappears. Stage aim and the last HP, then verify both barriers and the health bar clear. |
| `ledge-hop.mjs` | 1 | Exercise 146 Phaser pursuit cases with real terrain collisions, including steps in both directions, low ceilings, stagger and gravity on all nine worlds with chasers. |
| `hostile-shot.mjs` | 1 | Run 36 stationary, sidestep and wall cases in a separate offline Phaser scene with Earth and Jupiter gravity. |
| `story.mjs` | 2 | Move and pause during the Moon opening. Follow a synthetic guest’s mixed legacy wins through the book. Stage a Mars landing and the last HP of the Pluto fight, reject a shard write, retry and answer by touch. Replay after reload by keyboard. |
| `levels.mjs` | 1 | Confirm regular builds ignore level links and leave saved guests alone. In practice mode, check all ten worlds and their prerequisite wins. |
| `crossings.mjs` | 4 | Use unpowered guests and the map. Stage each near bank, cross all seven pads in both directions by keyboard, compare jump height with gravity and check eight safe returns while holding movement. |
| `compact-map.mjs` | 1 | Measure text and hit targets at 568 × 255, 320 × 568 and 844 × 390. Check locked worlds, tap to travel, then switch to desktop orbits. |
| `return-flight.mjs` | 3 | Stage the last cliff on cleared Mars, Jupiter and Uranus. Walk into the arena on touch, board the rocket and compare the saved guest before and after the trip. |

### Optional call signs

The default crew uses fictional call signs. Only a local offline `--mode playtest` build accepts `MOON_STORY_CREW`, two comma-separated names of 1–10 ASCII letters. Include it explicitly in the clean build environment. The values become visible in the generated JavaScript. Keep personalized builds on loopback, out of git and away from hosted previews.

### Optional level shortcuts

For an offline playtest build, add `--mode playtest` to the build command after the npm separator. Run the same static preview on loopback and set `MOON_PLAYTEST=1` alongside `MOON_QA_URL` when running the browser tests. The default build ignores shortcuts. The development server also allows them while the backend is off.

To start at a crossing in a temporary practice session, use `?crossing=1#level=moon` after the entry path. Replace `moon` with `mars`, `jupiter` or `pluto` to try the others. Normal guests always start at their rocket.

Select **Level code** and enter a planet name such as `EARTH`. A link ending in `#level=earth` opens the same confirmation. The run is temporary. It starts at the landing site with the prerequisite bosses cleared. Pause and select **End practice** to return to the regular save. No player identity or save data is included in a link.

For slow software rendering, `MOON_QA_RENDERER=canvas` runs the two-boss, crossing and return-flight cases on Phaser’s Canvas fallback. The default lets Phaser choose. Either path still uses the real physics clock, touch inputs, damage and profile writes in a fresh offline browser.

Run `npm test` separately for input, migration, guest and account isolation, visit ownership, terrain, room definitions and build configuration. The auth guard repeats selected profile cases in an isolated process with a simulated SDK. The historical `scripts/authtest.mjs` command now runs that guard with no live mode. Passing these checks does not verify a backend. Test app suspension, multitouch, rotation, system gestures, cutouts and sound separately on physical phones and tablets.

Only static same-origin resources are allowed. The runner rejects online sign-in, non-loopback URLs, unexpected network activity and page errors. It does not start servers, submit credentials or use an existing browser profile.

## Backend boundary and future previews

Automatic Vite env prefixes and env-file loading are disabled. Only two explicitly selected public values can reach the game. `node scripts/offline/config.test.mjs` checks the dev transform without listening on a port, a production-style bundle, synthetic unrelated variables and invalid options. The browser runner above always requires an offline build.

Local builds and Vercel previews default to local profiles. For an **approved isolated test project** only, supply all three variables to the build process. On Vercel scope them to the intended Preview branch of an existing, initialized test project. Confirm project history and the target before authorizing any deployment. A first deployment can be production.

| Variable | Use |
|---|---|
| `MOON_TEST_PROJECT_REF` | Explicit opt-in. Verify the dedicated nonproduction project reference independently. |
| `VITE_SUPABASE_URL` | Exact `https://<reference>.supabase.co` with no trailing slash. |
| `VITE_SUPABASE_KEY` | Public `sb_publishable_` key for that project. Never use a secret, service-role key or session token. |

The reference checks a URL match. It cannot prove who owns a remote service or which project issued the key. Missing or invalid paired values with opt-in fail the build. The Vercel Production environment and the existing GitHub Pages deploy workflow reject test opt-in. Remove the opt-in and rebuild to return to offline mode. Built assets retain their original settings.

Keep the existing Pages deployment and backend unchanged. Pushing to `main` or manually dispatching the Pages workflow can replace the live game. The candidate has no automatic production connection. A future approved production change needs a separate reviewed production configuration for the existing adapter, isolated save tests, guest export from the old origin, backups and protection against old writers. Keep the previous known-good artifact available for rollback. Restoring a frontend alone cannot undo database changes.
