import {
  lstat,
  mkdir,
  chmod,
  unlink,
} from "node:fs/promises";

import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

export const runtimeDir = join(
  homedir(),
  ".discord",
  "relay",
  "run"
);

export const socketPath = join(
  runtimeDir,
  "approval.sock"
);

function isErrorCode(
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

export async function prepareRuntimeDirectory(): Promise<void> {
  await mkdir(runtimeDir, {
    recursive: true,
    mode: 0o700,
  });

  const information = await lstat(runtimeDir);

  if (
    !information.isDirectory() ||
    information.uid !== process.getuid?.()
  ) {
    throw new Error(
      "Unsafe IPC runtime directory."
    );
  }

  await chmod(runtimeDir, 0o700);
}

type SocketStatus =
  | "active"
  | "stale"
  | "missing"
  | "unknown";

function probeSocket(): Promise<SocketStatus> {
  return new Promise((resolve) => {
    const socket = createConnection(socketPath);

    let settled = false;

    function finish(status: SocketStatus): void {
      if (settled) {
        return;
      }

      settled = true;

      clearTimeout(timer);
      socket.destroy();

      resolve(status);
    }

    const timer = setTimeout(() => {
      finish("unknown");
    }, 2000);

    socket.once("connect", () => {
      finish("active");
    });

    socket.once("error", (error) => {
      if (isErrorCode(error, "ECONNREFUSED")) {
        finish("stale");
        return;
      }

      if (isErrorCode(error, "ENOENT")) {
        finish("missing");
        return;
      }

      finish("unknown");
    });

    socket.once("close", () => {
      finish("unknown");
    });
  });
}

export async function recoverStaleSocket(): Promise<void> {
  if (process.env.RELAY_INSTANCE_LOCKED !== "1") {
    throw new Error(
      "Socket recovery requires the instance lock."
    );
  }

  let information;

  try {
    information = await lstat(socketPath);
  } catch (error) {
    if (isErrorCode(error, "ENOENT")) {
      return;
    }

    throw error;
  }

  if (
    !information.isSocket() ||
    information.uid !== process.getuid?.()
  ) {
    throw new Error(
      "Unsafe IPC socket path. Refusing to remove it."
    );
  }

  const status = await probeSocket();

  if (status === "active") {
    throw new Error(
      "An active Relay IPC server already exists."
    );
  }

  if (status === "missing") {
    return;
  }

  if (status !== "stale") {
    throw new Error(
      "Unable to safely determine socket status."
    );
  }

  // Recheck the filesystem entry before removing it.
  try {
    const current = await lstat(socketPath);

    if (
      !current.isSocket() ||
      current.uid !== process.getuid?.() ||
      current.ino !== information.ino ||
      current.dev !== information.dev
    ) {
      throw new Error(
        "Socket changed during recovery."
      );
    }

    await unlink(socketPath);

    console.log(
      "[IPC] Recovered abandoned socket."
    );
  } catch (error) {
    if (!isErrorCode(error, "ENOENT")) {
      throw error;
    }
  }
}
