// bb-plugin-wsl-vscode: `bb code` opens a thread's workspace (or a file in
// it) in the Windows VS Code, attached to this WSL distro through the
// Remote - WSL extension.
//
// The app UI is bb's own "Open in" menu (it runs `code` from PATH); this
// plugin covers the CLI and agents. The bb server runs inside WSL as a
// systemd service, where WSL interop works but WSL_DISTRO_NAME is not set. Without it, VS Code's `bin/code` launcher does
// not detect WSL and starts Code.exe with a Linux path. We set it ourselves.
import { spawn, execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

const execFileAsync = promisify(execFile);

export const rpcContract = defineRpcContract({
  open_environment: {
    input: z.object({
      environmentId: z.string().min(1).max(100),
      // Optional file inside the environment, relative to its root.
      file: z.string().max(4096).optional(),
      line: z.number().int().positive().optional(),
    }),
    output: z.object({ opened: z.string() }),
  },
  status: {
    input: z.null(),
    output: z.object({
      ready: z.boolean(),
      codePath: z.string().nullable(),
      distro: z.string().nullable(),
      problem: z.string().nullable(),
    }),
  },
});

const DISTRO_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/** VS Code's WSL-aware launcher script, found on the Windows side. */
function detectCodeLauncher(): string | null {
  const candidates: string[] = [];
  const usersDir = "/mnt/c/Users";
  try {
    for (const user of readdirSync(usersDir)) {
      for (const app of ["Microsoft VS Code", "Microsoft VS Code Insiders"]) {
        const bin = app.endsWith("Insiders") ? "code-insiders" : "code";
        candidates.push(join(usersDir, user, "AppData/Local/Programs", app, "bin", bin));
      }
    }
  } catch {
    // /mnt/c not mounted: fall through to the system-wide installs.
  }
  candidates.push("/mnt/c/Program Files/Microsoft VS Code/bin/code");
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

/** The distro name, from `wslpath -w /` → `\\wsl.localhost\Ubuntu\`. */
async function detectDistro(): Promise<string | null> {
  if (process.env.WSL_DISTRO_NAME && DISTRO_PATTERN.test(process.env.WSL_DISTRO_NAME)) {
    return process.env.WSL_DISTRO_NAME;
  }
  try {
    const { stdout } = await execFileAsync("wslpath", ["-w", "/"], { timeout: 5000 });
    const match = /^\\\\wsl(?:\.localhost|\$)\\([^\\]+)\\?/i.exec(stdout.trim());
    return match && DISTRO_PATTERN.test(match[1]) ? match[1] : null;
  } catch {
    return null;
  }
}

export default async function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    codePath: {
      type: "string",
      label: "VS Code launcher",
      description:
        "Path to VS Code's WSL launcher script (…/Microsoft VS Code/bin/code). Empty: detect it under /mnt/c/Users.",
      default: "",
    },
    distro: {
      type: "string",
      label: "WSL distro name",
      description: "Name used in wsl+<distro> remotes. Empty: detect it with wslpath.",
      default: "",
    },
  });
  const configured = await settings.get();

  const codePath = configured.codePath.trim() || detectCodeLauncher();
  const distroSetting = configured.distro.trim();
  const distro = distroSetting
    ? DISTRO_PATTERN.test(distroSetting)
      ? distroSetting
      : null
    : await detectDistro();

  function problem(): string | null {
    if (codePath === null) return "VS Code launcher not found under /mnt/c. Set the codePath setting.";
    if (!existsSync(codePath)) return `VS Code launcher ${codePath} does not exist.`;
    if (distro === null) return "Could not detect the WSL distro name. Set the distro setting.";
    return null;
  }
  const startupProblem = problem();
  if (startupProblem) bb.log.warn(startupProblem);
  else bb.log.info(`ready: ${codePath} (wsl+${distro})`);

  /** Launch VS Code on `target` (a folder, or a file with an optional line). */
  async function launch(target: string, line?: number): Promise<void> {
    const issue = problem();
    if (issue) throw new Error(issue);
    const args = line === undefined ? [target] : ["--goto", `${target}:${line}`];
    await new Promise<void>((resolvePromise, reject) => {
      const child = spawn(codePath as string, args, {
        cwd: "/",
        detached: true,
        stdio: ["ignore", "ignore", "pipe"],
        env: { ...process.env, WSL_DISTRO_NAME: distro as string },
      });
      let stderr = "";
      child.stderr?.on("data", (chunk: Buffer) => {
        if (stderr.length < 2000) stderr += chunk.toString("utf8");
      });
      child.once("error", reject);
      // The launcher hands off to Code.exe and exits quickly; don't wait for
      // VS Code itself. A non-zero exit is a real failure worth reporting.
      const timer = setTimeout(() => {
        child.unref();
        resolvePromise();
      }, 15_000);
      child.once("exit", (code) => {
        clearTimeout(timer);
        if (code === 0) resolvePromise();
        else reject(new Error(`VS Code launcher exited with ${code}: ${stderr.trim().slice(0, 500)}`));
      });
    });
  }

  /** Resolve `file` inside `root`, refusing anything that escapes it. */
  function insideRoot(root: string, file: string): string {
    const target = resolve(root, file);
    const rel = relative(root, target);
    if (rel.startsWith("..") || isAbsolute(rel)) throw new Error("File is outside the workspace.");
    return target;
  }

  async function environmentPath(environmentId: string): Promise<string> {
    const environment = await bb.sdk.environments.get({ environmentId });
    if (!environment.path) throw new Error("This environment has no checkout path.");
    return environment.path;
  }

  bb.rpc.register(rpcContract, {
    open_environment: async ({ environmentId, file, line }) => {
      const root = await environmentPath(environmentId);
      const target = file ? insideRoot(root, file) : root;
      await launch(target, file ? line : undefined);
      return { opened: target };
    },
    status: async () => {
      const issue = problem();
      return { ready: issue === null, codePath, distro, problem: issue };
    },
  });

  const usage = [
    "Usage:",
    "  bb code                 Open the current thread's workspace (or the cwd) in VS Code",
    "  bb code <path> [--line N]  Open a folder or file (relative paths resolve from the cwd)",
    "  bb code status          Show the detected launcher and distro",
  ].join("\n");

  bb.cli.register({
    name: "code",
    summary: "Open a workspace or file in the Windows VS Code through Remote - WSL",
    commands: [
      { name: "open", summary: "Open the current workspace, or a folder or file", usage: "bb code [open] [path] [--line N]" },
      { name: "status", summary: "Show the detected launcher and distro", usage: "bb code status" },
    ],
    async run(argv, ctx) {
      if (argv.includes("--help") || argv.includes("-h") || argv[0] === "help") {
        return { exitCode: 0, stdout: usage };
      }
      if (argv[0] === "status" || argv.includes("--status")) {
        const issue = problem();
        return {
          exitCode: issue ? 1 : 0,
          stdout: `launcher: ${codePath ?? "(not found)"}\ndistro: ${distro ?? "(unknown)"}\n${issue ?? "ready"}`,
        };
      }
      if (argv[0] === "open") argv = argv.slice(1);
      let line: number | undefined;
      const rest: string[] = [];
      for (let i = 0; i < argv.length; i += 1) {
        if (argv[i] === "--line" || argv[i] === "-l") {
          const value = Number(argv[i + 1]);
          if (!Number.isInteger(value) || value < 1) return { exitCode: 1, stderr: `--line needs a positive integer\n${usage}` };
          line = value;
          i += 1;
        } else {
          rest.push(argv[i]);
        }
      }
      if (rest.length > 1) return { exitCode: 1, stderr: usage };
      try {
        let target: string;
        if (rest[0]) {
          const base = ctx.cwd ?? "/";
          target = resolve(base, rest[0]);
        } else if (ctx.threadId) {
          const thread = await bb.sdk.threads.get({ threadId: ctx.threadId });
          const environmentId = (thread as { environmentId?: string | null }).environmentId;
          target = environmentId ? await environmentPath(environmentId) : (ctx.cwd ?? "");
        } else {
          target = ctx.cwd ?? "";
        }
        if (!target) return { exitCode: 1, stderr: `Nothing to open.\n${usage}` };
        if (!existsSync(target)) return { exitCode: 1, stderr: `${target} does not exist.` };
        await launch(target, line);
        return { exitCode: 0, stdout: `Opened ${target}${line ? `:${line}` : ""} in VS Code (wsl+${distro}).` };
      } catch (error) {
        return { exitCode: 1, stderr: error instanceof Error ? error.message : String(error) };
      }
    },
  });
}
