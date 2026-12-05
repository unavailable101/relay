import "dotenv/config";

function requireEnv(key: string): string {
  const value = process.env[key]?.trim();

  if (!value) {
    throw new Error(
      `Missing environment variable: ${key}`
    );
  }

  return value;
}

export const env = Object.freeze({
  botToken: requireEnv("DISCORD_BOT_TOKEN"),
  applicationId: requireEnv("DISCORD_APPLICATION_ID"),
  guildId: requireEnv("DISCORD_GUILD_ID"),
  ownerId: requireEnv("DISCORD_OWNER_ID"),
  testChannelId: requireEnv("DISCORD_TEST_CHANNEL_ID"),

  codexNotificationChannelId: requireEnv("DISCORD_CODEX_NOTIFICATION_CHANNEL_ID"),
  codexApprovalChannelId: requireEnv("DISCORD_CODEX_APPROVAL_CHANNEL_ID"),
  codexSessionChannelId: requireEnv("DISCORD_CODEX_SESSION_CHANNEL_ID"),

  opencodeNotificationChannelId: requireEnv("DISCORD_OPENCODE_NOTIFICATION_CHANNEL_ID"),
  opencodeApprovalChannelId: requireEnv("DISCORD_OPENCODE_APPROVAL_CHANNEL_ID"),
  opencodeSessionChannelId: requireEnv("DISCORD_OPENCODE_SESSION_CHANNEL_ID"),

  claudecodeNotificationChannelId: requireEnv("DISCORD_CLAUDE_CODE_NOTIFICATION_CHANNEL_ID"),
  claudecodeApprovalChannelId: requireEnv("DISCORD_CLAUDE_CODE_APPROVAL_CHANNEL_ID"),
  claudecodeSessionChannelId: requireEnv("DISCORD_CLAUDE_CODE_SESSION_CHANNEL_ID"),
});
