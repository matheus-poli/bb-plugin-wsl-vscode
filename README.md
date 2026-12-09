# bb-plugin-wsl-vscode

Open a [bb](https://getbb.app) thread's workspace, or a file in it, in the
**Windows VS Code attached to WSL** (Remote - WSL), from the app or the CLI.

bb's built-in "Open in" editor targets only exist on macOS hosts. When the bb
server runs inside WSL, there is no way to jump from a thread to its checkout in
your editor. This plugin adds that.

## What it adds

| Where | What |
| --- | --- |
| Thread header | A **VS Code** button that opens the thread's environment |
| Thread menu (Open group) | **Open in VS Code (WSL)**, same action |
| CLI | `bb code`, see below |
| Agent skill | `wsl-vscode`, so agents use `bb code` when you ask them to open something in your editor |

The buttons only show up for threads whose environment has a checkout path.

### CLI

```sh
bb code                     # open the current thread's workspace (or the cwd)
bb code <path>              # open a folder or file; relative paths resolve from the cwd
bb code <file> --line 42    # open a file at a line (-l works too)
bb code status              # show the detected launcher and distro
```

`bb code open ...` is an alias of `bb code ...`.

## Requirements

- bb >= 0.50 running inside a WSL distro (the usual setup is a systemd service).
- VS Code installed on Windows, with the
  [WSL extension](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-wsl).
- WSL interop enabled (the default), with the Windows drive mounted at `/mnt/c`.

## Install

The repository is private, so install it from a local clone:

```sh
git clone git@github.com:matheus-poli/bb-plugin-wsl-vscode.git ~/Projects/bb-plugin-wsl-vscode
bb plugin install path:$HOME/Projects/bb-plugin-wsl-vscode
bb code status
```

bb builds the plugin on install. `bb code status` should end with `ready`.

To install it straight from GitHub instead, bb needs access to the private repo
over SSH:

```sh
bb plugin install git:git@github.com:matheus-poli/bb-plugin-wsl-vscode.git
```

## Settings

Both settings are optional. Leave them empty to auto-detect.

| Key | Default | Meaning |
| --- | --- | --- |
| `codePath` | detected | VS Code's WSL launcher script, `…/Microsoft VS Code/bin/code` on `/mnt/c` |
| `distro` | detected | Distro name used in `wsl+<distro>` remotes |

```sh
bb plugin config wsl-vscode                       # show
bb plugin config wsl-vscode set distro Ubuntu-24.04
bb plugin reload wsl-vscode                       # settings are read at startup
```

They are also under **Settings → Installed plugins** in the app.

Detection works like this:

- **Launcher:** the first file that exists among
  `/mnt/c/Users/*/AppData/Local/Programs/Microsoft VS Code/bin/code`, the same
  path for VS Code Insiders (`code-insiders`), then
  `/mnt/c/Program Files/Microsoft VS Code/bin/code`.
- **Distro:** `$WSL_DISTRO_NAME` if set; otherwise it parses `wslpath -w /`
  (`\\wsl.localhost\Ubuntu\` → `Ubuntu`).

## How it works

VS Code's `bin/code` script on Windows is WSL-aware: run from inside WSL, it
opens Code.exe with a `wsl+<distro>` remote instead of a Windows path. It
detects WSL through `WSL_DISTRO_NAME`. The bb systemd service doesn't have that
variable, so the launcher would open Linux paths as if they were Windows ones.
The plugin detects the distro and sets `WSL_DISTRO_NAME` itself when it spawns
the launcher.

The app never sends a path. It sends an environment id, and the server looks up
the checkout path through the bb SDK. A file passed to the RPC must resolve
inside that checkout.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `VS Code launcher not found under /mnt/c` | Set `codePath` to your install's `bin/code` |
| `Could not detect the WSL distro name` | Set `distro` (see `wsl.exe -l` on Windows) |
| VS Code opens a Windows folder that doesn't exist | The distro is wrong or missing; check `bb code status` |
| `VS Code launcher exited with N` | Run the launcher by hand from a WSL shell to see the error |
| No button on a thread | Its environment has no checkout path |

The plugin logs which launcher and distro it picked when it starts; see the
plugin's logs in bb.

## Development

See [AGENTS.md](AGENTS.md).
