---
name: wsl-vscode
description: Open a bb workspace or a file in the user's Windows VS Code attached to WSL (Remote - WSL), with `bb code`.
---

# Open in VS Code (WSL)

The bb server runs inside WSL; the user's editor is VS Code on Windows. Use
`bb code` when the user asks to open the project, a folder or a file in their
editor.

- `bb code` opens the current thread's workspace.
- `bb code <path>` opens a folder or file; relative paths resolve from the cwd.
- `bb code <file> --line 42` opens a file at a line.
- `bb code status` shows the detected VS Code launcher and distro.

In the app, the user opens VS Code from bb's own **Open in** menu in the
thread header; this plugin doesn't add buttons.

Settings (`bb plugin config wsl-vscode`): `codePath` (VS Code's `bin/code`
launcher on /mnt/c; empty = auto-detect) and `distro` (empty = detect with
`wslpath`). Reload the plugin after changing them.
