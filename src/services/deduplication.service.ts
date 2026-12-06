import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  mkdir,
  open,
  readdir,
  stat,
  unlink,
  appendFile,
} from "node:fs/promises";

const runtimeDirectory = join(
  homedir(),
  ".discord",
  "relay",
  "run"
);

const notificationDirectory = join(
  runtimeDirectory,
  "notifications"
);

const logPath = join(
  runtimeDirectory,
  "notifications.log"
);

const retentionPeriod =
  7 * 24 * 60 * 60 * 1000;

function isFileError(
  error: unknown,
  code: string
): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

async function prepareDirectory(): Promise<void> {
  await mkdir(notificationDirectory, {
    recursive: true,
    mode: 0o700,
  });
}

function getRecordPath(key: string): string {
  const hash = createHash("sha256")
    .update(key)
    .digest("hex");

  return join(
    notificationDirectory,
    `${hash}.lock`
  );
}

export async function logNotification(
  action: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  try {
    await prepareDirectory();

    const entry = JSON.stringify({
      timestamp: new Date().toISOString(),
      action,
      ...details,
    });

    await appendFile(
      logPath,
      entry + "\n",
      { mode: 0o600 }
    );
  } catch {
    console.error(
      "[Relay] Failed to write notification log."
    );
  }
}

export async function claimNotification(
  key: string
): Promise<boolean> {
  await prepareDirectory();

  const recordPath = getRecordPath(key);

  try {
    const file = await open(
      recordPath,
      "wx",
      0o600
    );

    await file.close();

    return true;
  } catch (error) {
    if (isFileError(error, "EEXIST")) {
      return false;
    }

    throw error;
  }
}

export async function releaseNotification(
  key: string
): Promise<void> {
  try {
    await unlink(getRecordPath(key));
  } catch (error) {
    if (!isFileError(error, "ENOENT")) {
      throw error;
    }
  }
}

export async function cleanupNotifications(): Promise<void> {
  await prepareDirectory();

  const entries = await readdir(
    notificationDirectory,
    { withFileTypes: true }
  );

  const cutoff = Date.now() - retentionPeriod;

  for (const entry of entries) {
    if (
      !entry.isFile() ||
      !/^[a-f0-9]{64}\.lock$/.test(entry.name)
    ) {
      continue;
    }

    const path = join(
      notificationDirectory,
      entry.name
    );

    try {
      const information = await stat(path);

      if (information.mtimeMs < cutoff) {
        await unlink(path);
      }
    } catch (error) {
      if (!isFileError(error, "ENOENT")) {
        console.error(
          "[Relay] Failed to clean notification record."
        );
      }
    }
  }
}
