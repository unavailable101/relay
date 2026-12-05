import { basename, isAbsolute } from "node:path";
import { hostname } from "node:os";
import { EmbedBuilder } from "discord.js";

import { env } from "../../config/env.js";

import {
  sendNotification,
} from "../../services/notification.service.js";

import {
  requestApproval,
} from "../../ipc/client.js";

import type {
  ApprovalDecision,
} from "../../services/approval.service.js";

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
    ? basename(event.cwd).slice(0, 256)
    : "Unknown project";

  const embed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle("⚠️ Codex permission requested")
    .setDescription(
      "This request requires local review in your Codex session."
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
      text: "Relay • Codex • Local approval",
    })
    .setTimestamp();

  await sendNotification({
    channelId: env.codexApprovalChannelId,
    content: `<@${env.ownerId}>`,
    embeds: [embed.toJSON()],
    mentionOwner: true,
  });
}

export async function requestCodexDecision(
  event: CodexApprovalEvent
): Promise<ApprovalDecision> {
  if (event.hook_event_name !== "PermissionRequest") {
    return "local";
  }

  async function fallback(): Promise<ApprovalDecision> {
    await handleCodexApproval(event).catch(() => {
      console.error("[Relay] Local notification failed.");
    });

    return "local";
  }

  if (
    event.tool_name !== "Bash" ||
    !event.session_id ||
    !event.cwd ||
    !isAbsolute(event.cwd) ||
    typeof event.tool_input !== "object" ||
    event.tool_input === null
  ) {
    return fallback();
  }

  const input = event.tool_input as Record<string, unknown>;
  const command = input.command;

  if (
    typeof command !== "string" ||
    !command.trim() ||
    command.length > 1000 ||
    event.cwd.length > 1000
  ) {
    return fallback();
  }

  // Avoid displaying commands that may contain secrets
  // or misleading formatting in Discord.
  const sensitivePattern =
    /password|passwd|secret|token|api[_-]?key|authorization|credential|private[_-]?key|\.env|\.ssh/i;

  const unsafeFormatting =
    /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069`]/;

  if (
    sensitivePattern.test(command) ||
    unsafeFormatting.test(command)
  ) {
    return fallback();
  }

  // Prefer the tool's working directory when supplied.
  // If it differs from the session directory, require
  // local review rather than showing misleading context.
  for (const key of ["cwd", "workdir"]) {
    if (
      input[key] !== undefined &&
      input[key] !== event.cwd
    ) {
      return fallback();
    }
  }

  const reason =
    typeof input.description === "string"
      ? input.description
      : "Codex requested permission to execute this command.";

  const decision = await requestApproval({
    project: basename(event.cwd).slice(0, 256) || "Unknown",
    sessionId: event.session_id,
    command,
    cwd: event.cwd,
    reason: sensitivePattern.test(reason)
      ? "Review the requested command."
      : reason.slice(0, 1000),
    mode: "codex",
  });

  if (decision === "local") {
    return fallback();
  }

  return decision;
}
