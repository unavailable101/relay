import { basename } from "node:path";
import { hostname } from "node:os";
import { EmbedBuilder } from "discord.js";

import { env } from "../../config/env.js";

import {
  sendNotification,
} from "../../services/notification.service.js";

import {
  claimNotification,
  releaseNotification,
  cleanupNotifications,
  logNotification,
} from "../../services/deduplication.service.js";

export interface CodexNotification {
  type: string;
  "thread-id"?: string;
  "turn-id"?: string;
  cwd?: string;
  "input-messages"?: string[];
  "last-assistant-message"?: string;
}

export async function handleCodexNotification(
  event: CodexNotification
): Promise<void> {
  if (event.type !== "agent-turn-complete") {
    return;
  }

  const threadId = event["thread-id"];
  const turnId = event["turn-id"];

  const project = event.cwd
    ? basename(event.cwd).slice(0, 1024)
    : "Unknown project";

  const metadata = {
    agent: "codex",
    project,
    threadId,
    turnId,
    pid: process.pid,
  };

  await logNotification(
    "received",
    metadata
  );

  const notificationKey =
    threadId && turnId
      ? JSON.stringify([
          "codex",
          "agent-turn-complete",
          threadId,
          turnId,
        ])
      : undefined;

  await cleanupNotifications().catch(() => {
    console.error(
      "[Relay] Notification cleanup failed."
    );
  });

  if (notificationKey) {
    const claimed = await claimNotification(
      notificationKey
    );

    if (!claimed) {
      await logNotification(
        "duplicate_skipped",
        metadata
      );

      return;
    }
  } else {
    await logNotification(
      "missing_event_identifiers",
      metadata
    );
  }

  try {
    const embed = new EmbedBuilder()
      .setColor(0x22c55e)
      .setTitle("✅ Codex turn completed")
      .setDescription(
        "Codex has finished responding and is ready for review."
      )
      .addFields(
        {
          name: "Project",
          value: project || "Unknown project",
          inline: true,
        },
        {
          name: "Agent",
          value: "Codex",
          inline: true,
        },
        {
          name: "Host",
          value: hostname(),
          inline: true,
        },
        {
          name: "Status",
          value: "Ready for review",
          inline: true,
        }
      )
      .setFooter({
        text: "Relay • Codex",
      })
      .setTimestamp();

    await sendNotification({
      channelId: env.codexNotificationChannelId,
      embeds: [embed.toJSON()],
    });

    await logNotification(
      "sent",
      metadata
    );
  } catch (error) {
    if (notificationKey) {
      await releaseNotification(
        notificationKey
      ).catch(() => {
        console.error(
          "[Relay] Failed to release notification claim."
        );
      });
    }

    await logNotification(
      "send_failed",
      metadata
    );

    throw error;
  }
}
