import {
  EmbedBuilder,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";

import { hostname } from "node:os";

export const pingCommand = {
  data: new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check if the bot is online."),

  async execute(
    interaction: ChatInputCommandInteraction
  ): Promise<void> {
    const latency = interaction.client.ws.ping;

    const embed = new EmbedBuilder()
      .setColor(0x22c55e)
      .setTitle("🏓 Pong!")
      .addFields(
        {
          name: "Status",
          value: "🟢 Online",
          inline: true,
        },
        {
          name: "Latency",
          value: `${latency} ms`,
          inline: true,
        },
        {
          name: "Host",
          value: hostname(),
          inline: true,
        }
      )
      .setFooter({
        text: "Bot is ready.",
      })
      .setTimestamp();

    await interaction.reply({
      embeds: [embed],
    });
  },
};
