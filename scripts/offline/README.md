# Moon Shard offline smoke tests

Use Node 22, npm, the `dev` launcher and an installed Chromium or Chrome. The pinned `puppeteer-core` dependency does not install a browser. Run in a clean worktree without local env files. Never point this runner at an authenticated game or a hosted preview.

In one terminal at the repo root, use an unused loopback port and a disposable static preview directory. The two empty Vite variables **must** be present to override the app defaults. Keep the launcher in the foreground.

```sh
(
  set -eu
  npm ci
  qa=$(mktemp -d)
  echo "Temporary QA directory is $qa"
  env -i HOME="$HOME" PATH="$PATH" TMPDIR="$qa" VITE_SUPABASE_URL='' VITE_SUPABASE_KEY='' \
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
    VITE_SUPABASE_URL='' VITE_SUPABASE_KEY='' dev start --port 5198 --yes
)
```

After `dev` reports HTTP 200, run in a second terminal at the repo root.

```sh
MOON_QA_URL=http://localhost:5198/index.html npm run test:offline
```

Set `MOON_CHROME` to an absolute executable path if auto-detection misses your browser. For a restricted Mac environment with Chrome Headless Shell, `MOON_SINGLE_PROCESS=1` enables the single-process software rendering fallback. Reserve it for the trusted local build. Stop the foreground launcher with Ctrl-C and discard only the temporary directory it printed.

The runner expects three passes. Desktop and emulated landscape phone each create a guest, change the suit, launch, reload and land to verify the selected sprite. A separate disposable profile loads the synthetic v1 save. Two Earth-to-Moon trips cover a sleeping boss and a live, sealed arena, listener teardown, a cleared arena and continued frames. The runner stages the long walk and return to the rocket using the Phaser debug handle. It uses real map clicks and keyboard movement across the arena threshold. The phone case tests touch menus, with physical multitouch still requiring separate playtesting.

Only static same-origin resources are allowed. The runner rejects online sign-in, non-loopback URLs, unexpected network activity and page errors. It does not start servers, submit credentials or use an existing browser profile.
