import {
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
} from "discord.js";

import { env } from "./config/env.js";

import {
  pingCommand,
} from "./discord/commands/ping.js";

import {
  approvalTestCommand,
} from "./discord/commands/approval-test.js";

import {
  handleApprovalTest,
  handlePendingApproval,
} from "./discord/interactions/approval.js";

import {
  startIPCServer,
  stopIPCServer,
} from "./ipc/server.js";

if (process.env.RELAY_INSTANCE_LOCKED !== "1") {
  console.error(
    "[Relay] Start Relay using npm run dev or npm start."
  );

  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

const commands = new Map([
  [pingCommand.data.name, pingCommand],
  [approvalTestCommand.data.name, approvalTestCommand],
]);

let shuttingDown = false;

client.once(
  Events.ClientReady,
  async (readyClient) => {
    if (shuttingDown) {
      return;
    }

    console.log("----------------------------");
    console.log(
      `Logged in as ${readyClient.user.tag}`
    );
    console.log("Status: Online");
    console.log("----------------------------");

    try {
      await startIPCServer(readyClient);

      if (!shuttingDown) {
        console.log(
          "Approval service: Ready"
        );
      }
    } catch (error) {
      console.error(
        "[Relay] Failed to start IPC server:",
        error
      );

      process.exitCode = 1;

      await shutdown();
    }
  }
);

client.on(
  Events.InteractionCreate,
  async (interaction) => {
    if (shuttingDown) {
      if (
        interaction.isButton() ||
        interaction.isChatInputCommand()
      ) {
        await interaction.reply({
          content: "Relay is shutting down.",
          flags: MessageFlags.Ephemeral,
        }).catch(() => {});
      }

      return;
    }

    if (interaction.isButton()) {
      try {
        if (
          interaction.customId.startsWith(
            "approval-test:"
          )
        ) {
          await handleApprovalTest(interaction);
        } else if (
          interaction.customId.startsWith(
            "approval:"
          )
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
      if (interaction.guildId !== env.guildId) {
        await interaction.reply({
          content: "This server is not authorized.",
          flags: MessageFlags.Ephemeral,
        });

        return;
      }

      if (interaction.user.id !== env.ownerId) {
        await interaction.reply({
          content: "You are not authorized.",
          flags: MessageFlags.Ephemeral,
        });

        return;
      }

      if (
        interaction.channelId !== env.testChannelId
      ) {
        await interaction.reply({
          content: "Please use the testing channel.",
          flags: MessageFlags.Ephemeral,
        });

        return;
      }

      const command = commands.get(
        interaction.commandName
      );

      if (!command) {
        await interaction.reply({
          content: "Unknown command.",
          flags: MessageFlags.Ephemeral,
        });

        return;
      }

      await command.execute(interaction);
    } catch (error) {
      console.error(
        "Command execution failed:",
        error
      );

      const response = {
        content: "An unexpected error occurred.",
        flags: MessageFlags.Ephemeral as const,
      };

      if (
        interaction.replied ||
        interaction.deferred
      ) {
        await interaction.followUp(response)
          .catch(console.error);
      } else {
        await interaction.reply(response)
          .catch(console.error);
      }
    }
  }
);

client.on(Events.Error, (error) => {
  console.error(
    "Discord client error:",
    error
  );
});

async function shutdown(): Promise<void> {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  console.log("[Relay] Shutting down...");

  const forceExit = setTimeout(() => {
    console.error(
      "[Relay] Shutdown deadline exceeded."
    );

    process.exit(1);
  }, 10_000);

  try {
    await stopIPCServer();
  } catch (error) {
    console.error(
      "[Relay] IPC shutdown failed:",
      error
    );

    process.exitCode = 1;
  } finally {
    client.destroy();

    clearTimeout(forceExit);

    console.log(
      "[Relay] Shutdown complete."
    );

    // Allow a short period for remaining output.
    setTimeout(() => {
      process.exit(process.exitCode ?? 0);
    }, 100);
  }
}

process.once("SIGINT", () => {
  void shutdown();
});

process.once("SIGTERM", () => {
  void shutdown();
});

client.login(env.botToken).catch(
  async (error) => {
    console.error(
      "Failed to connect to Discord:",
      error
    );

    process.exitCode = 1;

    await shutdown();
  }
);
