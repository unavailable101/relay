import {
  REST,
  Routes,
  type APIEmbed,
} from "discord.js";

import { env } from "../config/env.js";

const rest = new REST({
  version: "10",
  timeout: 10_000,
  retries: 1,
}).setToken(env.botToken);

export interface NotificationOptions {
  channelId: string;
  content?: string;
  embeds?: APIEmbed[];
  mentionOwner?: boolean;
}

export async function sendNotification(
  options: NotificationOptions
): Promise<void> {
  const {
    channelId,
    content,
    embeds,
    mentionOwner = false,
  } = options;

  await rest.post(
    Routes.channelMessages(channelId),
    {
      body: {
        content: content,
        embeds: embeds,
        allowed_mentions: {
          parse: [],
          users: mentionOwner
            ? [env.ownerId]
            : [],
        },
      },
    }
  );
}
