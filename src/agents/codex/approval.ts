import { basename } from "node:path";
import { hostname } from "node:os";
import { EmbedBuilder } from "discord.js";

import { env } from "../../config/env.js";

import {
  sendNotification,
} from "../../services/notification.service.js";

export interface CodexApprovalEvent {
  hook_event_name: string;
  session_id?: string;
  turn_id?: string;
  cwd?: string;
  tool_name?: string;
  tool_input?: unknown;
}

export async function handleCodexApproval(
  event: CodexApprovalEvent
): Promise<void> {
  if (event.hook_event_name !== "PermissionRequest") {
    return;
  }

  const project = event.cwd
    ? basename(event.cwd).slice(0, 1024)
    : "Unknown project";

  const embed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle("⚠️ Codex permission requested")
    .setDescription(
      "Check your Codex session for a possible approval request."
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
        name: "Requested tool",
        value: (event.tool_name || "Unknown").slice(0, 1024),
        inline: true,
      },
      {
        name: "Session",
        value: (event.session_id || "Unknown").slice(0, 1024),
      }
    )
    .setFooter({
      text: "Relay • Codex • Permission request",
    })
    .setTimestamp();

  await sendNotification({
    channelId: env.codexApprovalChannelId,
    content: `<@${env.ownerId}>`,
    embeds: [embed.toJSON()],
    mentionOwner: true,
  });
}
