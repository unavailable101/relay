import {
  createServer,
  type Server,
  type Socket,
} from "node:net";

import { chmodSync } from "node:fs";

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

import {
  socketPath,
  prepareRuntimeDirectory,
  recoverStaleSocket,
} from "./runtime.js";

import {
  formatApprovalCode,
} from "../security/approval-policy.js";

export { socketPath };

let server: Server | undefined;
let stopping = false;

let shutdownPromise:
  | Promise<void>
  | undefined;

const connections = new Set<Socket>();
const activeRequests = new Set<Promise<void>>();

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
): boolean {
  if (
    socket.destroyed ||
    !socket.writable ||
    socket.writableEnded
  ) {
    return false;
  }

  socket.end(
    JSON.stringify({ decision }) + "\n"
  );

  return true;
}

async function processRequest(
  socket: Socket,
  input: ApprovalRequest,
  client: Client
): Promise<void> {
  if (stopping || socket.destroyed) {
    respond(socket, "local");
    return;
  }

  const { request, decision } =
    approvalService.create(input);

  const cancelRequest = () => {
    approvalService.cancel(request.id);
  };

  socket.once("close", cancelRequest);

  let message:
    | Awaited<ReturnType<typeof sendApprovalMessage>>
    | undefined;

  try {
    message = await sendApprovalMessage(
      client,
      request
    );
  } catch {
    console.error(
      `[IPC] Approval message delivery failed: ${request.id}`
    );

    approvalService.cancel(request.id);
  }

  const result = await decision;

  const delivered = respond(socket, result);

  socket.removeListener(
    "close",
    cancelRequest
  );

  if (!message) {
    return;
  }

  const outcome = {
    allow: {
      title: "✅ Approval decision sent",
      color: 0x22c55e,
    },

    deny: {
      title: "❌ Rejection decision sent",
      color: 0xef4444,
    },

    local: {
      title: "💻 Local approval required",
      color: 0x64748b,
    },
  }[result];

  const embed = new EmbedBuilder()
    .setTitle(
      delivered
        ? outcome.title
        : "⚠️ Approval connection closed"
    )
    .setColor(
      delivered
        ? outcome.color
        : 0x64748b
    )
    .setDescription(
      !delivered
        ? "The original IPC connection is no longer available."
        : request.mode === "codex"
          ? "Decision submitted to Relay's approval connection."
          : "Simulated IPC decision."
    )
    .addFields(
      {
        name: "Project",
        value: formatApprovalCode(request.project),
      },
      {
        name: "Requested command",
        value: formatApprovalCode(request.command),
      }
    )
    .setFooter({
      text: `Relay • ${request.id}`,
    })
    .setTimestamp();

  if (request.cwd) {
    embed.addFields({
      name: "Working directory",
      value: formatApprovalCode(request.cwd),
    });
  }

  await message.edit({
    embeds: [embed],
    components: [],
  }).catch(() => {
    console.error(
      `[IPC] Failed to update approval message: ${request.id}`
    );
  });
}

function handleConnection(
  socket: Socket,
  client: Client
): void {
  connections.add(socket);

  socket.once("close", () => {
    connections.delete(socket);
  });

  socket.on("error", () => {
    socket.destroy();
  });

  if (
    stopping ||
    connections.size > 50
  ) {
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
    if (stopping) {
      respond(socket, "local");
      return;
    }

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

      const task = processRequest(
        socket,
        input,
        client
      ).catch(() => {
        console.error(
          "[IPC] Approval request processing failed."
        );

        respond(socket, "local");
      });

      activeRequests.add(task);

      void task.finally(() => {
        activeRequests.delete(task);
      });
    } catch {
      respond(socket, "local");
    }
  });
}

export async function startIPCServer(
  client: Client
): Promise<void> {
  if (server) {
    throw new Error(
      "IPC server is already initialized."
    );
  }

  if (stopping) {
    throw new Error(
      "Relay is shutting down."
    );
  }

  await prepareRuntimeDirectory();
  await recoverStaleSocket();

  if (stopping) {
    throw new Error(
      "Relay is shutting down."
    );
  }

  const activeServer = createServer(
    (socket) => {
      handleConnection(socket, client);
    }
  );

  server = activeServer;

  try {
    await new Promise<void>(
      (resolve, reject) => {
        activeServer.once("error", reject);

        activeServer.listen(socketPath, () => {
          activeServer.removeListener(
            "error",
            reject
          );

          activeServer.on("error", (error) => {
            console.error(
              "[IPC]",
              error.message
            );

            // A broken IPC listener should not leave
            // Relay running in a misleading ready state.
            process.exitCode = 1;
            process.kill(process.pid, "SIGTERM");
          });

          try {
            chmodSync(socketPath, 0o600);

            resolve();
          } catch (error) {
            reject(error);
          }
        });
      }
    );
  } catch (error) {
    if (activeServer.listening) {
      await new Promise<void>((resolve) => {
        activeServer.close(() => resolve());
      });
    }

    server = undefined;

    throw error;
  }

  console.log(
    `[IPC] Listening on ${socketPath}`
  );
}

export function stopIPCServer(): Promise<void> {
  if (shutdownPromise) {
    return shutdownPromise;
  }

  stopping = true;

  shutdownPromise = performShutdown();

  return shutdownPromise;
}

async function performShutdown(): Promise<void> {
  console.log("[IPC] Stopping approval server...");

  const activeServer = server;

  const serverClosed = new Promise<void>(
    (resolve) => {
      if (!activeServer) {
        resolve();
        return;
      }

      activeServer.close(() => {
        resolve();
      });
    }
  );

  // Resolve all pending approvals as local decisions.
  approvalService.cancelAll();

  // Allow pending request handlers to send their
  // local decisions and update Discord messages.
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      Promise.allSettled([...activeRequests]),

      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 5000);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }

  // Handle idle connections and any requests that
  // did not finish during the grace period.
  for (const socket of connections) {
    respond(socket, "local");
  }

  const forceCloseTimer = setTimeout(() => {
    for (const socket of connections) {
      socket.destroy();
    }
  }, 1000);

  try {
    await serverClosed;
  } finally {
    clearTimeout(forceCloseTimer);
  }

  server = undefined;

  console.log("[IPC] Approval server stopped.");
}
