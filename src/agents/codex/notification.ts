import { basename } from "node:path";
import { hostname } from "node:os";
import { EmbedBuilder } from "discord.js";

import { env } from "../../config/env.js";

import {
  sendNotification,
} from "../../services/notification.service.js";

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

  const project = event.cwd
    ? basename(event.cwd).slice(0, 1024)
    : "Unknown project";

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
}
