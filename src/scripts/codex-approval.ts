import {
  requestCodexDecision,
  type CodexApprovalEvent,
} from "../agents/codex/approval.js";

import type {
  ApprovalDecision,
} from "../services/approval.service.js";

function outputDecision(
  decision: ApprovalDecision
): void {
  if (decision === "local") {
    return;
  }

  const output = {
    hookSpecificOutput: {
      hookEventName: "PermissionRequest",

      decision: {
        behavior: decision,

        ...(decision === "deny"
          ? {
              message:
                "Rejected by the user through Relay.",
            }
          : {}),
      },
    },
  };

  process.stdout.write(
    JSON.stringify(output) + "\n"
  );
}

async function main(): Promise<void> {
  let rawEvent = "";

  process.stdin.setEncoding("utf8");

  for await (const chunk of process.stdin) {
    rawEvent += chunk;

    if (Buffer.byteLength(rawEvent) > 65_536) {
      throw new Error("Hook payload is too large.");
    }
  }

  if (!rawEvent.trim()) {
    return;
  }

  const event: unknown = JSON.parse(rawEvent);

  if (
    typeof event !== "object" ||
    event === null ||
    !("hook_event_name" in event) ||
    event.hook_event_name !== "PermissionRequest"
  ) {
    return;
  }

  for (const key of [
    "cwd",
    "session_id",
    "turn_id",
    "tool_name",
  ] as const) {
    if (
      key in event &&
      typeof (event as Record<string, unknown>)[key]
        !== "string"
    ) {
      return;
    }
  }

  const decision = await requestCodexDecision(
    event as CodexApprovalEvent
  );

  outputDecision(decision);
}

main().catch(() => {
  console.error(
    "[Relay] Remote approval unavailable. Using local approval."
  );

  process.exitCode = 0;
});
