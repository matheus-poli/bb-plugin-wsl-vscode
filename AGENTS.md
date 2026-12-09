# AGENTS.md

Guidance for coding agents working on this repository.

## What this is

A bb plugin. Its `bb code` CLI opens a thread's workspace or a file in the
Windows VS Code, attached to WSL, and it ships an agent skill for it. The
README covers behavior and settings for users.

It has no app UI on purpose. bb's own "Open in" menu covers the app on Linux
since 0.50, as long as a `code` shim is on PATH (see the README). Version 0.1
had a header button and a menu entry; they were removed in 0.2 as duplicates.
Don't add them back.

## Layout

| Path | Role |
| --- | --- |
| `package.json` | npm package plus the bb manifest (`bb` key: name, description, icon, `server`) |
| `server.ts` | Everything: settings, launcher and distro detection, the RPC contract, the `bb code` CLI |
| `skills/wsl-vscode/SKILL.md` | Agent skill shipped with the plugin, telling agents when and how to use `bb code` |
| `components/`, `hooks/`, `lib/`, `components.json` | shadcn/ui scaffolding from the bb plugin template; unused while there is no app |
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
reload the plugin, and exercise the path you touched: `bb code status`
or `bb code <file> --line N`.

## How it works, and why

- The RPC (`open_environment`, `status`) has no caller inside this repo now.
  It stays as a stable entry point for other plugins or a future UI.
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

- RPC callers send an `environmentId`, never a path. The server resolves the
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
- Keep the RPC contract exported from `server.ts`, so a frontend can import
  its type (`useRpc<typeof rpcContract>`).
- User-facing strings are short and say what to do next (see `problem()`).
- When behavior, commands or settings change, update `README.md` and
  `skills/wsl-vscode/SKILL.md` in the same change.
- Bump `version` in `package.json` for user-visible changes.
- The SDK version is pinned in `devDependencies` (`@get-bb/plugin-sdk`) and
  required in `engines`. Raise both together.

## References

- `bb guide plugins`: install, reload, config, build and dev commands.
- The `bb-global-skills:bb-plugin-authoring` skill: the full plugin SDK
  reference, covering manifest, server API, app slots and RPC.
