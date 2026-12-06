import { createConnection } from "node:net";

import type {
  ApprovalRequest,
  ApprovalDecision,
} from "../services/approval.service.js";

import { socketPath } from "./runtime.js";

export function requestApproval(
  request: ApprovalRequest
): Promise<ApprovalDecision> {
  return new Promise((resolve) => {
    const socket = createConnection(socketPath);

    let settled = false;
    let buffer = "";

    const connectionTimer = setTimeout(() => {
      console.error(
        "[IPC Client] Connection timed out."
      );

      finish("local");
    }, 3000);

    const requestTimer = setTimeout(() => {
      console.error(
        "[IPC Client] Approval request timed out."
      );

      finish("local");
    }, 310_000);

    function finish(
      decision: ApprovalDecision
    ): void {
      if (settled) {
        return;
      }

      settled = true;

      clearTimeout(connectionTimer);
      clearTimeout(requestTimer);

      socket.destroy();

      resolve(decision);
    }

    socket.setEncoding("utf8");

    socket.once("connect", () => {
      clearTimeout(connectionTimer);

      socket.write(
        JSON.stringify(request) + "\n"
      );
    });

    socket.on("data", (chunk) => {
      buffer += chunk;

      if (Buffer.byteLength(buffer) > 4096) {
        console.error(
          "[IPC Client] Response exceeds size limit."
        );

        finish("local");
        return;
      }

      const newline = buffer.indexOf("\n");

      if (newline === -1) {
        return;
      }

      if (buffer.slice(newline + 1).trim()) {
        finish("local");
        return;
      }

      try {
        const result: unknown = JSON.parse(
          buffer.slice(0, newline)
        );

        if (
          typeof result !== "object" ||
          result === null ||
          !("decision" in result)
        ) {
          finish("local");
          return;
        }

        if (
          result.decision === "allow" ||
          result.decision === "deny" ||
          result.decision === "local"
        ) {
          finish(result.decision);
          return;
        }

        finish("local");
      } catch {
        console.error(
          "[IPC Client] Invalid response."
        );

        finish("local");
      }
    });

    socket.once("error", (error) => {
      const code = (
        error as NodeJS.ErrnoException
      ).code;

      console.error(
        `[IPC Client] Connection failed: ${code ?? "UNKNOWN"}`
      );

      finish("local");
    });

    socket.once("close", () => {
      if (!settled) {
        console.error(
          "[IPC Client] Connection closed before decision."
        );
      }

      finish("local");
    });
  });
}
