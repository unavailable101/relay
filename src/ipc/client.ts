import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

import type {
  ApprovalRequest,
  ApprovalDecision,
} from "../services/approval.service.js";

const socketPath = join(
  homedir(),
  ".discord",
  "relay",
  "run",
  "approval.sock"
);

export function requestApproval(
  request: ApprovalRequest
): Promise<ApprovalDecision> {
  return new Promise((resolve) => {
    const socket = createConnection(socketPath);

    let settled = false;
    let buffer = "";

    const timer = setTimeout(() => {
      finish("local");
    }, 310_000);

    function finish(
      decision: ApprovalDecision
    ): void {
      if (settled) {
        return;
      }

      settled = true;

      clearTimeout(timer);
      socket.destroy();

      resolve(decision);
    }

    socket.setEncoding("utf8");

    socket.once("connect", () => {
      socket.write(
        JSON.stringify(request) + "\n"
      );
    });

    socket.on("data", (chunk) => {
      buffer += chunk;

      if (Buffer.byteLength(buffer) > 4096) {
        finish("local");
        return;
      }

      const newline = buffer.indexOf("\n");

      if (newline === -1) {
        return;
      }

      try {
        const result = JSON.parse(
          buffer.slice(0, newline)
        );

        if (
          result.decision === "allow" ||
          result.decision === "deny" ||
          result.decision === "local"
        ) {
          finish(result.decision);
        } else {
          finish("local");
        }
      } catch {
        finish("local");
      }
    });

    socket.once("error", () => {
      finish("local");
    });

    socket.once("close", () => {
      finish("local");
    });
  });
}
