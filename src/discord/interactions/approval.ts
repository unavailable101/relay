import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Client,
} from "discord.js";

import { env } from "../../config/env.js";

import {
  approvalService,
  type PendingApproval,
} from "../../services/approval.service.js";

import {
  isSafeDisplayText,
  isRemoteCommandEligible,
  isRemoteDirectoryEligible,
  isValidSessionId,
  formatApprovalCode,
} from "../../security/approval-policy.js";

export async function handleApprovalTest(
  interaction: ButtonInteraction
): Promise<void> {
  if (!interaction.customId.startsWith("approval-test:")) {
    return;
  }

  if (
    interaction.user.id !== env.ownerId ||
    interaction.guildId !== env.guildId ||
    interaction.channelId !== env.testChannelId
  ) {
    await interaction.reply({
      content: "You are not authorized to make this decision.",
      flags: MessageFlags.Ephemeral,
    });

    return;
  }

  const decision = interaction.customId.split(":")[1];

  const outcomes = {
    allow: {
      title: "✅ Approved",
      color: 0x22c55e,
      description: "You approved the simulated request.",
    },
    deny: {
      title: "❌ Rejected",
      color: 0xef4444,
      description: "You rejected the simulated request.",
    },
    local: {
      title: "💻 Local approval",
      color: 0x64748b,
      description: "You chose to decide on your laptop.",
    },
  };

  if (
    decision !== "allow" &&
    decision !== "deny" &&
    decision !== "local"
  ) {
    await interaction.reply({
      content: "Invalid decision.",
      flags: MessageFlags.Ephemeral,
    });

    return;
  }

  const outcome = outcomes[decision];

  const embed = new EmbedBuilder()
    .setColor(outcome.color)
    .setTitle(outcome.title)
    .setDescription(outcome.description)
    .setFooter({
      text: "Relay • Simulation only",
    })
    .setTimestamp();

  await interaction.update({
    embeds: [embed],
    components: [],
  });
}

export async function sendApprovalMessage(
  client: Client,
  request: PendingApproval
) {
  const isRealRequest = request.mode === "codex";

  // Validate the display content before sending it.
  if (
    !isSafeDisplayText(request.command, 1000) ||
    !isSafeDisplayText(request.project, 256) ||
    !isValidSessionId(request.sessionId)
  ) {
    throw new Error(
      "Unsafe approval request content."
    );
  }

  if (
    request.cwd !== undefined &&
    !isSafeDisplayText(request.cwd, 1000)
  ) {
    throw new Error(
      "Unsafe approval working directory."
    );
  }

  // Revalidate real requests at the server boundary.
  if (
    isRealRequest &&
    (
      !isRemoteCommandEligible(request.command) ||
      !isRemoteDirectoryEligible(request.cwd)
    )
  ) {
    throw new Error(
      "Request requires local approval."
    );
  }

  const channel = await client.channels.fetch(
    env.codexApprovalChannelId
  );

  if (
    !channel ||
    !channel.isSendable() ||
    !("guildId" in channel) ||
    channel.guildId !== env.guildId
  ) {
    throw new Error(
      "Invalid approval channel."
    );
  }

  if (!approvalService.get(request.id)) {
    throw new Error(
      "Approval request is no longer pending."
    );
  }

  const embed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(
      isRealRequest
        ? "⚠️ Codex approval required"
        : "⚠️ Relay simulated approval"
    )
    .setDescription(
      isRealRequest
        ? "Review the complete command before approving. Approval applies only to this request."
        : "IPC test only. No Linux command will execute."
    )
    .addFields(
      {
        name: "Project",
        value: formatApprovalCode(request.project),
        inline: true,
      },
      {
        name: "Session",
        value: request.sessionId,
        inline: true,
      },
      {
        name: "Requested command",
        value: formatApprovalCode(request.command),
      }
    );

  if (request.cwd) {
    embed.addFields({
      name: "Working directory",
      value: formatApprovalCode(request.cwd),
    });
  }

  embed
    .addFields(
      {
        name: "Reason",
        value: isRealRequest
          ? "Codex requested permission to execute this command."
          : "Simulated IPC approval request.",
      },
      {
        name: "Expires",
        value: `<t:${Math.floor(
          request.expiresAt / 1000
        )}:R>`,
      }
    )
    .setFooter({
      text: `Relay • ${request.id}`,
    })
    .setTimestamp();

  const buttons =
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`approval:${request.id}:allow`)
        .setLabel("Approve once")
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId(`approval:${request.id}:deny`)
        .setLabel("Reject")
        .setStyle(ButtonStyle.Danger),

      new ButtonBuilder()
        .setCustomId(`approval:${request.id}:local`)
        .setLabel("Decide locally")
        .setStyle(ButtonStyle.Secondary)
    );

  const message = await channel.send({
    content: `<@${env.ownerId}>`,
    embeds: [embed],
    components: [buttons],
    allowedMentions: {
      parse: [],
      users: [env.ownerId],
    },
  });

  const bound = approvalService.bindMessage(
    request.id,
    message.id
  );

  if (!bound) {
    const expiredEmbed = EmbedBuilder
      .from(embed)
      .setColor(0x64748b)
      .setTitle("⚠️ Approval no longer available")
      .setDescription(
        "This request expired or was cancelled. Review your local Codex session."
      );

    await message.edit({
      embeds: [expiredEmbed],
      components: [],
    }).catch(() => {
      console.error(
        "[Relay] Failed to update inactive approval."
      );
    });

    throw new Error(
      "Approval request is no longer pending."
    );
  }

  return message;
}

export async function handlePendingApproval(
  interaction: ButtonInteraction
): Promise<void> {
  if (!interaction.customId.startsWith("approval:")) {
    return;
  }

  if (
    interaction.user.id !== env.ownerId ||
    interaction.guildId !== env.guildId ||
    interaction.channelId !== env.codexApprovalChannelId
  ) {
    await interaction.reply({
      content: "You are not authorized.",
      flags: MessageFlags.Ephemeral,
    });

    return;
  }

  const parts = interaction.customId.split(":");

  if (parts.length !== 3) {
    await interaction.reply({
      content: "Invalid approval request.",
      flags: MessageFlags.Ephemeral,
    });

    return;
  }

  const [, requestId, decision] = parts;

  const validRequestId =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!validRequestId.test(requestId)) {
    await interaction.reply({
      content: "Invalid request identifier.",
      flags: MessageFlags.Ephemeral,
    });

    return;
  }

  if (
    decision !== "allow" &&
    decision !== "deny" &&
    decision !== "local"
  ) {
    await interaction.reply({
      content: "Invalid decision.",
      flags: MessageFlags.Ephemeral,
    });

    return;
  }

  if (!approvalService.get(requestId)) {
    await interaction.reply({
      content:
        "This request has expired or has already been resolved.",
      flags: MessageFlags.Ephemeral,
    });

    return;
  }

  await interaction.deferUpdate();

  // Revalidate the request after the asynchronous
  // acknowledgement. It may have expired meanwhile.
  const accepted = approvalService.decide(
    requestId,
    decision,
    interaction.message.id
  );

  if (!accepted) {
    await interaction.followUp({
      content:
        "This request has expired, is invalid, or has already been resolved.",
      flags: MessageFlags.Ephemeral,
    });
  }
}
