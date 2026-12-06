# Relay

A self-hosted Discord bridge for AI coding agents. Receive completion notifications and respond to supported permission requests from Discord without having to stay in front of your terminal.

Relay currently supports **OpenAI Codex CLI** on Linux. It runs locally on your machine, uses your own Discord bot, and requires no additional hosted backend.

## Features

- Completion notifications with persistent duplicate-event detection.
- Interactive permission requests with **Approve once**, **Reject**, and **Decide locally** buttons.
- Independent pending requests for concurrent Codex sessions.
- Local approval fallback for unsupported, sensitive, expired, or unavailable remote requests.
- Owner, server, channel, and message validation for approval interactions.
- Unix domain socket communication with restricted filesystem permissions.
- Single-instance locking, stale socket recovery, and graceful shutdown.
- Automatic startup and crash recovery through a manually configured systemd user service.
- Local notification diagnostics and automated approval security tests.

## Supported agents

| Agent | Status |
| --- | --- |
| OpenAI Codex CLI | Supported (completion notifications and eligible Bash permission requests) |
| OpenCode | Planned |
| Claude Code | Planned |

Other permission types and ordinary conversational questions are not currently supported for remote responses.

## Requirements

- Linux with Bash and `flock` (tested on Linux Mint).
- Node.js 24 and npm (tested with Node.js 24.18.0; older versions have not been validated).
- Codex CLI with `notify` and `PermissionRequest` hook support (tested with version 0.174.0).
- A Discord bot and a private Discord server.
- An active internet connection.
- systemd with user services, if automatic startup is desired.

## Getting started

### 1. Install Relay

The current implementation expects Relay to be located at `~/.discord/relay`.

```bash
mkdir -p ~/.discord
git clone https://github.com/unavailable101/relay.git ~/.discord/relay
cd ~/.discord/relay
npm ci
chmod 700 .
chmod 700 scripts/*.sh
```

### 2. Configure Discord

Create an application and bot in the [Discord Developer Portal](https://discord.com/developers/applications). Install the bot in your private server with the `bot` and `applications.commands` scopes.

Grant the bot access to the configured channels, including View Channel, Send Messages, Embed Links, and Read Message History. Privileged gateway intents are not needed for the current implementation.

Suggested channel layout:

```text
SYSTEM
└── #testing
CODEX
├── #notifications
├── #approvals
└── #sessions
```

Channel names are configurable through their IDs. The sessions channel is reserved for future functionality.

Enable Discord Developer Mode to copy server, user, and channel IDs. Keep the bot token private.

### 3. Configure environment variables

Create `.env` in the repository root with the following settings. Replace the placeholders for your bot and Discord channels with your actual values.

```dotenv
DISCORD_BOT_TOKEN=your-bot-token
DISCORD_APPLICATION_ID=your-application-id
DISCORD_GUILD_ID=your-server-id
DISCORD_OWNER_ID=your-user-id
DISCORD_TEST_CHANNEL_ID=your-testing-channel-id

DISCORD_CODEX_NOTIFICATION_CHANNEL_ID=your-notification-channel-id
DISCORD_CODEX_APPROVAL_CHANNEL_ID=your-approval-channel-id
DISCORD_CODEX_SESSION_CHANNEL_ID=your-session-channel-id

# Reserved for future agent integrations. The current configuration
# requires nonempty values even though these channels are not used.
DISCORD_OPENCODE_NOTIFICATION_CHANNEL_ID=unused
DISCORD_OPENCODE_APPROVAL_CHANNEL_ID=unused
DISCORD_OPENCODE_SESSION_CHANNEL_ID=unused
DISCORD_CLAUDE_CODE_NOTIFICATION_CHANNEL_ID=unused
DISCORD_CLAUDE_CODE_APPROVAL_CHANNEL_ID=unused
DISCORD_CLAUDE_CODE_SESSION_CHANNEL_ID=unused

RELAY_LOG_LEVEL=info
```

```bash
chmod 600 .env
npm run register
npm run typecheck
npm run test:security
npm run build
npm start
```

Once Relay is ready, run `/ping` in your testing channel to verify connectivity. Run `/approval-test` to test the Discord buttons, or `npm run test:approval` in a second terminal to test the IPC bridge. Neither approval simulation executes a shell command.

### 4. Connect Codex CLI

Add the following top-level setting to `~/.codex/config.toml`. Replace `/home/YOUR_USER` with your actual home directory. Place it before TOML table headers such as `[tui]`, not inside another table.

```toml
notify = ["/home/YOUR_USER/.discord/relay/scripts/codex-notify.sh"]
```

Add the following `PermissionRequest` handler to `~/.codex/hooks.json`:

```json
{
  "hooks": {
    "PermissionRequest": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "/home/YOUR_USER/.discord/relay/scripts/codex-approval.sh",
            "timeout": 330,
            "statusMessage": "Waiting for Relay approval"
          }
        ]
      }
    ]
  }
}
```

If you already have hooks configured, merge this handler into the existing configuration rather than replacing the file. Preserve any existing `notify` integration you still need. Restart Codex and review hook trust using `/hooks` when prompted.

Completion notifications are sent directly through Discord's REST API. Interactive approvals require the Relay server to be running.

## How it works

```mermaid
flowchart LR
    C[Codex CLI] -->|Turn completed| N[Notification hook]
    N -->|Discord REST API| D[Discord]
    C -->|Permission request| H[Approval hook]
    H -->|Unix socket| R[Relay server]
    R -->|Approval buttons| D
    D -->|User decision| R
    R -->|Decision| H
    H -->|Hook response| C
```

Relay does not execute the requested command. It returns a decision to the original Codex hook, and Codex remains responsible for handling the request.

For eligible permission requests, the hook waits for a Discord decision for up to five minutes. Selecting **Decide locally**, losing the IPC connection, or reaching the approval timeout returns control to Codex's native approval flow.

## Running in the background

Relay can be run manually with `npm start` or managed by a systemd user service. The service should use the existing `scripts/start-relay.sh production` launcher and a PATH containing your Node.js installation.

Automatic startup has been tested with a locally configured systemd service. A reusable service template and installer are planned; they are not included in the repository yet.

If you have configured `relay.service`, use the following commands:

| Command | Description |
| --- | --- |
| `systemctl --user status relay.service` | Check service status |
| `systemctl --user start relay.service` | Start Relay |
| `systemctl --user stop relay.service` | Stop Relay |
| `systemctl --user restart relay.service` | Restart Relay |
| `journalctl --user -u relay.service -f` | Follow service logs |

Stop the service before launching Relay manually. The laptop must remain awake and connected to the internet. Systemd cannot preserve running Codex sessions across a reboot.

## Development

| Command | Description |
| --- | --- |
| `npm run dev` | Run with TypeScript watch mode |
| `npm run typecheck` | Check TypeScript types |
| `npm test` | Run automated tests |
| `npm run test:security` | Run approval security tests |
| `npm run test:approval` | Simulate an interactive IPC approval |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm start` | Launch the production build |
| `npm run register` | Register Discord slash commands |

After changing the source, run type checking, tests, and the production build before restarting the service.

```bash
npm run typecheck && npm test && npm run build
```

Notification diagnostics are stored in `run/notifications.log`. Approval hook diagnostics are written to stderr to keep the hook's JSON output clean. Runtime files and logs are not intended to be committed.

## Project structure

```text
relay/
├── scripts/       # Shell launchers and hook entry points
├── src/
│   ├── agents/    # Coding agent adapters
│   ├── config/    # Environment and runtime configuration
│   ├── discord/   # Commands and approval interactions
│   ├── ipc/       # Unix socket server and client
│   ├── scripts/   # TypeScript hook entry points and IPC test
│   ├── security/  # Approval eligibility and display policy
│   ├── services/  # Approval and notification management
│   ├── tests/     # Automated tests
│   ├── utils/     # Shared utilities
│   └── index.ts   # Relay server entry point
├── package.json
└── tsconfig.json
```

## Security and limitations

Relay is intended for personal, single-user use with a private Discord server. It is not a fully audited remote execution or multi-user authorization system.

- Keep `.env`, bot tokens, logs, and runtime files out of version control. Rotate any exposed bot token.
- Keep Codex's sandbox and approval policy enabled. Relay does not automatically approve requests.
- Review the entire command and working directory before approving. If anything is unclear, choose local approval.
- Command text and working directories sent to Discord leave your machine. Sensitive-content filtering is best-effort and cannot detect every secret.
- Remote approvals are limited to supported Bash requests. Unsupported or ambiguous requests fall back to local approval.
- IPC permissions restrict access to the local user account; Relay does not protect against malicious processes already running as that user.
- A returned approval decision is not proof that Codex executed the command successfully.

## Roadmap

- [x] Codex completion notifications and interactive approvals
- [x] Persistent notification deduplication
- [x] IPC lifecycle and approval security improvements
- [x] Local systemd startup and crash recovery
- [ ] Complete logging and configuration cleanup
- [ ] Reusable systemd template, environment example, and installation scripts
- [ ] Session management and improved diagnostics
- [ ] OpenCode and Claude Code integrations

Relay is an ongoing personal project. Additional agent support will be introduced after the Codex integration is stable.
