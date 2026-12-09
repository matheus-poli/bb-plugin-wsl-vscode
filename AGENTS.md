# AGENTS.md

Guidance for coding agents working on this repository.

## What this is

A bb plugin. It opens a thread's workspace or a file in the Windows VS Code,
attached to WSL, from a thread header button, a thread menu entry, and the
`bb code` CLI. The README covers behavior and settings for users.

## Layout

| Path | Role |
| --- | --- |
| `package.json` | npm package plus the bb manifest (`bb` key: name, description, icon, `server`, `app`) |
| `server.ts` | Server side: settings, launcher and distro detection, the RPC contract, the `bb code` CLI |
| `app.tsx` | Frontend: two `experimental_threadAction` slots that call the `open_environment` RPC |
| `skills/wsl-vscode/SKILL.md` | Agent skill shipped with the plugin, telling agents when and how to use `bb code` |
| `components/`, `hooks/`, `lib/`, `components.json` | shadcn/ui scaffolding from the bb plugin template; not used by `app.tsx` right now |
| `dist/` | Build output; generated, git-ignored |

The plugin id is `wsl-vscode`.

## Commands

```sh
npm install                          # dependencies (also needed for typechecking)
npx tsc -p .                         # typecheck; tsconfig has noEmit
bb plugin build .                    # compile into dist/ without touching the server
bb plugin dev .                      # watch, rebuild and reload while you edit
bb plugin reload wsl-vscode          # restart on the current sources
bb code status                       # smoke test: should print "ready"
```

There are no automated tests. Before calling a change done, run the typecheck,
reload the plugin, and exercise the path you touched: `bb code status`,
`bb code <file> --line N`, or the button in the app.

## How it works, and why

- bb's built-in "Open in" targets only exist on macOS hosts, which is why this
  plugin exists at all.
- The bb server runs in WSL as a systemd service, without `WSL_DISTRO_NAME`.
  VS Code's `bin/code` launcher needs that variable to detect WSL; without it,
  Code.exe gets a Linux path and opens it as a Windows one. `launch()` sets the
  variable explicitly. Don't remove that.
- The launcher hands off to Code.exe and exits. `launch()` waits for its exit
  code, up to 15 s, and then detaches; it never waits for VS Code itself.
- Settings are read once, at plugin startup. Changing them needs
  `bb plugin reload wsl-vscode`.

## Security invariants

Keep these when changing the server:

- The app sends an `environmentId`, never a path. The server resolves the
  checkout through `bb.sdk.environments.get`.
- An RPC `file` must stay inside the environment root (`insideRoot`). Reject
  anything that escapes it.
- The distro name must match `DISTRO_PATTERN` before it reaches the
  environment of a spawned process.
- Spawn with an argument array (`spawn(codePath, args)`), never through a
  shell.
- The CLI can open any existing path the caller names, since it runs with the
  caller's own permissions. The RPC is the boundary that needs the checks.

## Conventions

- TypeScript in strict mode; ES modules; `zod` schemas for RPC input and output.
- Keep the RPC contract in `server.ts` and import its type in `app.tsx`
  (`useRpc<typeof rpcContract>`), so both sides stay in sync.
- User-facing strings are short and say what to do next (see `problem()`).
- When behavior, commands or settings change, update `README.md` and
  `skills/wsl-vscode/SKILL.md` in the same change.
- Bump `version` in `package.json` for user-visible changes.
- The SDK version is pinned in `devDependencies` (`@get-bb/plugin-sdk`) and
  required in `engines`. Raise both together, and check the `experimental_*`
  slot APIs still exist when you do.

## References

- `bb guide plugins`: install, reload, config, build and dev commands.
- The `bb-global-skills:bb-plugin-authoring` skill: the full plugin SDK
  reference, covering manifest, server API, app slots and RPC.
