import {
  handleCodexNotification,
  type CodexNotification,
} from "../agents/codex/notification.js";

async function main(): Promise<void> {
  const rawEvent = process.argv[2];

  if (!rawEvent) {
    throw new Error(
      "No Codex notification payload provided."
    );
  }

  const event: unknown = JSON.parse(rawEvent);

  if (
    typeof event !== "object" ||
    event === null ||
    !("type" in event) ||
    typeof event.type !== "string" ||
    ("cwd" in event &&
      typeof event.cwd !== "string")
  ) {
    throw new Error(
      "Invalid Codex notification payload."
    );
  }

  await handleCodexNotification(
    event as CodexNotification
  );
}

main().catch((error) => {
  console.error(
    "[Relay] Codex notification failed:",
    error instanceof Error
      ? error.message
      : "Unknown error"
  );

  process.exitCode = 1;
});
