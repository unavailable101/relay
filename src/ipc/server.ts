import {
  createServer,
  type Server,
  type Socket,
} from "node:net";

import {
  mkdirSync,
  lstatSync,
  chmodSync,
} from "node:fs";

import { homedir } from "node:os";
import { join } from "node:path";

import {
  EmbedBuilder,
  type Client,
} from "discord.js";

import {
  approvalService,
  type ApprovalRequest,
  type ApprovalDecision,
} from "../services/approval.service.js";

import {
  sendApprovalMessage,
} from "../discord/interactions/approval.js";

const runtimeDir = join(
  homedir(),
  ".discord",
  "relay",
  "run"
);

export const socketPath = join(
  runtimeDir,
  "approval.sock"
);

let server: Server | undefined;

const connections = new Set<Socket>();

function prepareRuntimeDirectory(): void {
  mkdirSync(runtimeDir, {
    recursive: true,
    mode: 0o700,
  });

  const stat = lstatSync(runtimeDir);

  if (
    !stat.isDirectory() ||
    stat.uid !== process.getuid?.()
  ) {
    throw new Error("Unsafe IPC runtime directory.");
  }

  chmodSync(runtimeDir, 0o700);
}

function isApprovalRequest(
  value: unknown
): value is ApprovalRequest {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const data = value as Record<string, unknown>;

  return (
    typeof data.project === "string" &&
    data.project.length > 0 &&
    data.project.length <= 256 &&

    typeof data.sessionId === "string" &&
    data.sessionId.length > 0 &&
    data.sessionId.length <= 256 &&

    typeof data.command === "string" &&
    data.command.length > 0 &&
    data.command.length <= 1000 &&

    (
      data.reason === undefined ||
      (
        typeof data.reason === "string" &&
        data.reason.length <= 1000
      )
    ) &&

    (
      data.cwd === undefined ||
      (
        typeof data.cwd === "string" &&
        data.cwd.length <= 1000
      )
    ) &&

    (
      data.mode === undefined ||
      data.mode === "simulation" ||
      data.mode === "codex"
    ) &&

    (
      data.mode !== "codex" ||
      (
        typeof data.cwd === "string" &&
        data.cwd.startsWith("/")
      )
    )
  );
}

function respond(
  socket: Socket,
  decision: ApprovalDecision
): void {
  if (!socket.destroyed && socket.writable) {
    socket.end(
      JSON.stringify({ decision }) + "\n"
    );
  }
}

async function processRequest(
  socket: Socket,
  input: ApprovalRequest,
  client: Client
): Promise<void> {
  const { request, decision } =
    approvalService.create(input);

  socket.once("close", () => {
    approvalService.cancel(request.id);
  });

  let message:
    | Awaited<ReturnType<typeof sendApprovalMessage>>
    | undefined;

  try {
    message = await sendApprovalMessage(client, request);
  } catch {
    approvalService.cancel(request.id);
  }

  const result = await decision;

  respond(socket, result);

  if (message) {
    const outcome = {
      allow: {
        title: "✅ Approved",
        color: 0x22c55e,
      },
      deny: {
        title: "❌ Rejected",
        color: 0xef4444,
      },
      local: {
        title: "💻 Local approval required",
        color: 0x64748b,
      },
    }[result];

    const embed = new EmbedBuilder()
      .setTitle(outcome.title)
      .setColor(outcome.color)
      .setDescription(
        request.mode === "codex"
          ? "Decision returned through Relay's approval bridge."
          : "Simulated IPC decision."
      )
      .addFields(
        {
          name: "Project",
          value: request.project,
        },
        {
          name: "Requested command",
          value: request.command,
        }
      )
      .setFooter({
        text: `Relay • ${request.id}`,
      })
      .setTimestamp();

    await message.edit({
      embeds: [embed],
      components: [],
    }).catch(() => {
      console.error(
        "[IPC] Failed to update approval message."
      );
    });
  }
}

export async function startIPCServer(
  client: Client
): Promise<void> {
  prepareRuntimeDirectory();

  server = createServer((socket) => {
    connections.add(socket);

    socket.once("close", () => {
      connections.delete(socket);
    });

    socket.on("error", () => {
      socket.destroy();
    });

    if (connections.size > 50) {
      respond(socket, "local");
      return;
    }

    let buffer = "";
    let received = false;

    socket.setEncoding("utf8");
    socket.setTimeout(10_000);

    socket.on("timeout", () => {
      socket.destroy();
    });

    socket.on("data", (chunk) => {
      if (received) {
        socket.destroy();
        return;
      }

      buffer += chunk;

      if (Buffer.byteLength(buffer) > 16_384) {
        socket.destroy();
        return;
      }

      const newline = buffer.indexOf("\n");

      if (newline === -1) {
        return;
      }

      received = true;

      if (buffer.slice(newline + 1).trim()) {
        socket.destroy();
        return;
      }

      socket.setTimeout(310_000);

      try {
        const input: unknown = JSON.parse(
          buffer.slice(0, newline)
        );

        if (!isApprovalRequest(input)) {
          respond(socket, "local");
          return;
        }

        void processRequest(
          socket,
          input,
          client
        ).catch(() => {
          socket.destroy();
        });
      } catch {
        respond(socket, "local");
      }
    });
  });

  const activeServer = server;

  await new Promise<void>((resolve, reject) => {
    activeServer.once("error", reject);

    activeServer.listen(socketPath, () => {
      chmodSync(socketPath, 0o600);

      activeServer.removeListener("error", reject);

      activeServer.on("error", (error) => {
        console.error("[IPC]", error.message);
      });

      resolve();
    });
  });

  console.log(`[IPC] Listening on ${socketPath}`);
}

export function stopIPCServer(): void {
  approvalService.cancelAll();

  for (const socket of connections) {
    respond(socket, "local");
  }

  server?.close();
  server = undefined;
}
