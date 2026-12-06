import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { join } from "node:path";

import {
  mkdir,
  open,
  readdir,
  stat,
  unlink,
  lstat,
  chmod,
} from "node:fs/promises";

import { paths } from "../config/paths.js";
import { limits } from "../config/constants.js";
import { createLogger } from "../utils/logger.js";

const logger = createLogger("deduplication");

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
  for (const directory of [
    paths.runtime,
    paths.notificationRecords,
  ]) {
    await mkdir(directory, {
      recursive: true,
      mode: 0o700,
    });

    const information = await lstat(directory);

    if (
      !information.isDirectory() ||
      information.uid !== process.getuid?.()
    ) {
      throw new Error(
        "Unsafe notification runtime directory."
      );
    }

    await chmod(directory, 0o700);
  }
}

function getRecordPath(key: string): string {
  const hash = createHash("sha256")
    .update(key)
    .digest("hex");

  return join(
    paths.notificationRecords,
    `${hash}.lock`
  );
}

function appendBoundedLog(
  entry: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = join(
      paths.root,
      "scripts",
      "append-notification-log.sh"
    );

    const child = spawn(
      "/bin/bash",
      [
        script,
        paths.notificationLog,
        String(
          limits.notificationLogMaximumBytes
        ),
      ],
      {
        stdio: ["pipe", "ignore", "ignore"],
      }
    );

    child.once("error", reject);

    child.once("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error("Log writer failed.")
        );
      }
    });

    child.stdin.on("error", reject);

    child.stdin.end(entry + "\n");
  });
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

    await appendBoundedLog(entry);
  } catch {
    logger.warn(
      "Failed to write notification log."
    );
  }
}

export async function claimNotification(
  key: string
): Promise<boolean> {
  await prepareDirectory();

  try {
    const file = await open(
      getRecordPath(key),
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
    paths.notificationRecords,
    { withFileTypes: true }
  );

  const cutoff =
    Date.now() - limits.notificationRetention;

  for (const entry of entries) {
    if (
      !entry.isFile() ||
      !/^[a-f0-9]{64}\.lock$/.test(entry.name)
    ) {
      continue;
    }

    const path = join(
      paths.notificationRecords,
      entry.name
    );

    try {
      const information = await stat(path);

      if (information.mtimeMs < cutoff) {
        await unlink(path);
      }
    } catch (error) {
      if (!isFileError(error, "ENOENT")) {
        logger.warn(
          "Failed to clean notification record."
        );
      }
    }
  }
}
