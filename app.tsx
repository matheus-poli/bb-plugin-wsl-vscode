// Frontend: a "VS Code" button in the thread header plus the same entry in
// every thread menu. Both ask the server to open the thread's environment;
// the server resolves the path itself, so the client never supplies one.
import { definePluginApp, experimental_THREAD_ACTION_GROUPS, useRpc } from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import type { rpcContract } from "./server";

type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;

function useOpenRpc(): Rpc {
  return useRpc<typeof rpcContract>();
}

async function openEnvironment(rpc: Rpc, environmentId: string): Promise<void> {
  try {
    const { opened } = await rpc.call("open_environment", { environmentId });
    toast.success("Opening in VS Code", { description: opened });
  } catch (error) {
    toast.error("Could not open VS Code", {
      description: error instanceof Error ? error.message : String(error),
    });
  }
}

export default definePluginApp((app) => {
  app.slots.experimental_threadAction({
    id: "open-vscode-header",
    title: "VS Code",
    icon: "Code",
    group: "wsl-vscode",
    placement: "header",
    useData: useOpenRpc,
    item: ({ thread, data }) =>
      thread.environment?.path
        ? {
            label: "VS Code",
            icon: "Code",
            run: () => openEnvironment(data, thread.environment!.id),
          }
        : null,
  });

  app.slots.experimental_threadAction({
    id: "open-vscode",
    title: "Open in VS Code (WSL)",
    icon: "Code",
    group: experimental_THREAD_ACTION_GROUPS.open,
    useData: useOpenRpc,
    item: ({ thread, data }) =>
      thread.environment?.path
        ? {
            label: "Open in VS Code (WSL)",
            icon: "Code",
            run: () => openEnvironment(data, thread.environment!.id),
          }
        : null,
  });
});
