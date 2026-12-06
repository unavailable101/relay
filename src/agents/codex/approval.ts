import { basename } from "node:path";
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

import {
  isRemoteCommandEligible,
  isRemoteDirectoryEligible,
  isValidSessionId,
} from "../../security/approval-policy.js";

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

  const project =
    isRemoteDirectoryEligible(event.cwd)
      ? basename(event.cwd).slice(0, 256)
      : "Private or unsupported project";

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
        value:
          event.tool_name === "Bash"
            ? "Bash"
            : "Other tool",
        inline: true,
      },
      {
        name: "Session",
        value:
          isValidSessionId(event.session_id)
            ? event.session_id
            : "Unavailable",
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
      console.error(
        "[Relay] Local notification failed."
      );
    });

    return "local";
  }

  if (
    event.tool_name !== "Bash" ||
    !isValidSessionId(event.session_id) ||
    !isRemoteDirectoryEligible(event.cwd) ||
    typeof event.tool_input !== "object" ||
    event.tool_input === null ||
    Array.isArray(event.tool_input)
  ) {
    return fallback();
  }

  const input = event.tool_input as Record<
    string,
    unknown
  >;

  const command = input.command;

  if (!isRemoteCommandEligible(command)) {
    return fallback();
  }

  const supportedFields = new Set([
    "command",
    "cwd",
    "workdir",
    "description",
  ]);

  // Unknown arguments may affect the requested
  // permission or execution context.
  if (
    Object.keys(input).some(
      (key) => !supportedFields.has(key)
    )
  ) {
    return fallback();
  }

  for (const key of ["cwd", "workdir"]) {
    if (
      input[key] !== undefined &&
      input[key] !== event.cwd
    ) {
      return fallback();
    }
  }

  let decision: ApprovalDecision;

  try {
    decision = await requestApproval({
      project:
        basename(event.cwd).slice(0, 256) ||
        "Unknown project",

      sessionId: event.session_id,

      command,

      cwd: event.cwd,

      reason:
        "Codex requested permission to execute this command.",

      mode: "codex",
    });
  } catch {
    console.error(
      "[Relay] Remote approval request failed."
    );

    return fallback();
  }

  if (decision === "local") {
    return fallback();
  }

  return decision;
}
