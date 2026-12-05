import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";

export const approvalTestCommand = {
  data: new SlashCommandBuilder()
    .setName("approval-test")
    .setDescription("Test Relay's interactive approval buttons."),

  async execute(
    interaction: ChatInputCommandInteraction
  ): Promise<void> {
    const embed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle("⚠️ Test approval request")
      .setDescription(
        "This is a simulation. No Linux command will execute."
      )
      .addFields(
        {
          name: "Project",
          value: "relay-test",
          inline: true,
        },
        {
          name: "Requested command",
          value: "`echo 'Hello from Relay'`",
        },
        {
          name: "Status",
          value: "Awaiting decision",
        }
      )
      .setTimestamp();

    const buttons =
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId("approval-test:allow")
          .setLabel("Approve once")
          .setStyle(ButtonStyle.Success),

        new ButtonBuilder()
          .setCustomId("approval-test:deny")
          .setLabel("Reject")
          .setStyle(ButtonStyle.Danger),

        new ButtonBuilder()
          .setCustomId("approval-test:local")
          .setLabel("Decide locally")
          .setStyle(ButtonStyle.Secondary)
      );

    await interaction.reply({
      embeds: [embed],
      components: [buttons],
    });
  },
};
