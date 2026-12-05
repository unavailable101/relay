import {
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
} from "discord.js";

import { env } from "./config/env.js";
import { pingCommand } from "./discord/commands/ping.js";

import {
  approvalTestCommand,
} from "./discord/commands/approval-test.js";

import {
  handleApprovalTest,
} from "./discord/interactions/approval.js";

import {
  startIPCServer,
  stopIPCServer,
} from "./ipc/server.js";

import {
  handlePendingApproval,
} from "./discord/interactions/approval.js";

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

const commands = new Map([
  [pingCommand.data.name, pingCommand],
  [approvalTestCommand.data.name, approvalTestCommand],
]);

client.once(
  Events.ClientReady,
  async (readyClient) => {
    console.log("----------------------------");
    console.log(`Logged in as ${readyClient.user.tag}`);
    console.log("Status: Online");
    console.log("----------------------------");

    try {
      await startIPCServer(readyClient);

      console.log(
        "Approval service: Ready"
      );
    } catch (error) {
      console.error(
        "Failed to start IPC server:",
        error
      );

      console.error(
        "Interactive approvals are unavailable."
      );
    }
  }
);

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isButton()) {
    try {
      if (
        interaction.customId.startsWith("approval-test:")
      ) {
        await handleApprovalTest(interaction);
      } else if (
        interaction.customId.startsWith("approval:")
      ) {
        await handlePendingApproval(interaction);
      }
    } catch (error) {
      console.error(
        "Button interaction failed:",
        error
      );
    }

    return;
  }

  if (!interaction.isChatInputCommand()) {
    return;
  }

  try {
    // Only allow commands from your private server.
    if (interaction.guildId !== env.guildId) {
      await interaction.reply({
        content: "This server is not authorized.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    // Only allow your Discord account.
    if (interaction.user.id !== env.ownerId) {
      await interaction.reply({
        content: "You are not authorized.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    // Restrict commands to our testing channel for now.
    if (interaction.channelId !== env.testChannelId) {
      await interaction.reply({
        content: "Please use the testing channel.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const command = commands.get(interaction.commandName);

    if (!command) {
      await interaction.reply({
        content: "Unknown command.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await command.execute(interaction);
  } catch (error) {
    console.error("Command execution failed:", error);

    const response = {
      content: "An unexpected error occurred.",
      flags: MessageFlags.Ephemeral as const,
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(response).catch(console.error);
    } else {
      await interaction.reply(response).catch(console.error);
    }
  }
});

client.on(Events.Error, (error) => {
  console.error("Discord client error:", error);
});

function shutdown(): void {
  console.log("Shutting down...");

  stopIPCServer();

  client.destroy();
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

client.login(env.botToken).catch((error) => {
  console.error("Failed to connect to Discord:", error);
  process.exitCode = 1;
});
