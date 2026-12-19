# Moon Shard offline smoke tests

Use Node 22, npm, the `dev` launcher and an installed Chromium or Chrome. The pinned `puppeteer-core` dependency does not install a browser. Run in a clean worktree without local env files. Never point this runner at an authenticated game or a hosted preview.

In one terminal at the repo root, use an unused loopback port and a disposable static preview directory. The build defaults to offline. The example uses cached npm packages and a clean environment to keep other workstation settings out of the run. If the cache is empty, complete a normal dependency install before offline testing. Keep the launcher in the foreground.

```sh
(
  set -eu
  npm_config_update_notifier=false npm ci --offline --no-audit --no-fund
  node scripts/offline/config.test.mjs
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

The runner expects three passes. Desktop and emulated landscape phone each create a guest, change the suit, launch, reload and land to verify the selected sprite. A separate disposable profile loads the synthetic v1 save. Two Earth-to-Moon trips cover a sleeping boss and a live, sealed arena, listener teardown, a cleared arena and continued frames. The runner stages the long walk and return to the rocket using the Phaser debug handle. It uses real map clicks and keyboard movement across the arena threshold. The phone case tests touch menus, with physical multitouch still requiring separate playtesting.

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
