import {
  handleCodexApproval,
  type CodexApprovalEvent,
} from "../agents/codex/approval.js";

async function main(): Promise<void> {
  let rawEvent = "";

  process.stdin.setEncoding("utf8");

  for await (const chunk of process.stdin) {
    rawEvent += chunk;
  }

  if (!rawEvent.trim()) {
    throw new Error("No approval payload provided.");
  }

  const event: unknown = JSON.parse(rawEvent);

  if (
    typeof event !== "object" ||
    event === null ||
    !("hook_event_name" in event) ||
    typeof event.hook_event_name !== "string"
  ) {
    throw new Error("Invalid approval payload.");
  }

  for (const key of [
    "cwd",
    "session_id",
    "turn_id",
    "tool_name",
  ] as const) {
    if (
      key in event &&
      typeof (event as Record<string, unknown>)[key] !== "string"
    ) {
      throw new Error(`Invalid field: ${key}`);
    }
  }

  await handleCodexApproval(
    event as CodexApprovalEvent
  );
}

main().catch(() => {
  console.error("[Relay] Approval notification failed.");
  process.exitCode = 1;
});
