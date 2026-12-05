import { REST, Routes } from "discord.js";

import { env } from "./config/env.js";
import { pingCommand } from "./discord/commands/ping.js";

import {
  approvalTestCommand,
} from "./discord/commands/approval-test.js";

const commands = [
  pingCommand.data.toJSON(),
  approvalTestCommand.data.toJSON(),
];

const rest = new REST({
  version: "10",
}).setToken(env.botToken);

async function registerCommands(): Promise<void> {
  console.log("Registering slash commands...");

  await rest.put(
    Routes.applicationGuildCommands(
      env.applicationId,
      env.guildId
    ),
    {
      body: commands,
    }
  );

  console.log("Slash commands registered successfully.");
}

registerCommands().catch((error) => {
  console.error("Failed to register commands:", error);
  process.exitCode = 1;
});
