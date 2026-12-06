import {
  handleCodexNotification,
  type CodexNotification,
} from "../agents/codex/notification.js";

function isCodexNotification(
  value: unknown
): value is CodexNotification {
  if (
    typeof value !== "object" ||
    value === null
  ) {
    return false;
  }

  const event = value as Record<
    string,
    unknown
  >;

  if (typeof event.type !== "string") {
    return false;
  }

  const optionalStringFields = [
    "cwd",
    "thread-id",
    "turn-id",
    "last-assistant-message",
  ];

  for (const field of optionalStringFields) {
    if (
      event[field] !== undefined &&
      typeof event[field] !== "string"
    ) {
      return false;
    }
  }

  if (
    event["input-messages"] !== undefined &&
    (
      !Array.isArray(event["input-messages"]) ||
      !event["input-messages"].every(
        (message) => typeof message === "string"
      )
    )
  ) {
    return false;
  }

  return true;
}

async function main(): Promise<void> {
  const rawEvent = process.argv[2];

  if (!rawEvent) {
    throw new Error(
      "No Codex notification payload provided."
    );
  }

  const event: unknown = JSON.parse(rawEvent);

  if (!isCodexNotification(event)) {
    throw new Error(
      "Invalid Codex notification payload."
    );
  }

  await handleCodexNotification(event);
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
