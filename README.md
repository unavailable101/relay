# Relay

Discord bot that notifies me when my AI coding agents finish a task or need approval.

I run several coding agents (Codex and others) at once. Relay lets me step away and get pinged in my private Discord server only when it matters: a task is **done**, an agent is **blocked and needs my approval**, or something **failed**.

## Features

- Done, needs-approval, and error notifications sent to Discord
- Approval requests that I can answer from Discord
- Slash commands, registered with a single script
- Written in TypeScript on discord.js

## Requirements

- Node.js 20 or newer
- A Discord application and bot (create one in the [Discord Developer Portal](https://discord.com/developers/applications))
- A Discord server where the bot has been added

## Setup

1. Clone the repo and install dependencies:

   ```bash
   git clone git@github.com:unavailable101/relay.git
   cd relay
   npm install
   ```

2. Create a `.env` file in the project root:

   ```env
   # TODO: match these names to what src/ reads
   DISCORD_TOKEN=your-bot-token
   DISCORD_CLIENT_ID=your-application-id
   DISCORD_GUILD_ID=your-server-id
   ```

3. Register the slash commands:

   ```bash
   npm run register
   ```

4. Start the bot:

   ```bash
   # development, restarts on file changes
   npm run dev

   # production
   npm run build
   npm start
   ```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Run the bot with auto-reload (tsx watch) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled bot |
| `npm run typecheck` | Type-check without emitting files |
| `npm run register` | Register the bot's slash commands with Discord |
| `npm run test:approval` | Run the approval IPC test script |

## Connecting an agent

<!-- TODO: describe how an agent sends an event to Relay, for example a hook or command that fires on completion or approval. -->

Each agent reports to Relay when it finishes or needs approval, and Relay forwards the message to the matching Discord channel.

## Suggested Discord channels

- `#done`: finished tasks
- `#blocked`: agents waiting for my approval
- `#errors`: failures and crashes

## Project structure

```
relay/
├── src/       Bot source code
├── scripts/   Helper scripts
└── package.json
```

## Security

Never commit your `.env` file or bot token. Make sure `.env` is listed in `.gitignore`. If a token leaks, reset it in the Developer Portal right away.
