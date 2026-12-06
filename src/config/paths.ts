import { homedir } from "node:os";
import { join } from "node:path";

const relayDirectory = join(
  homedir(),
  ".discord",
  "relay"
);

const runtimeDirectory = join(
  relayDirectory,
  "run"
);

export const paths = Object.freeze({
  root: relayDirectory,

  runtime: runtimeDirectory,

  approvalSocket: join(
    runtimeDirectory,
    "approval.sock"
  ),

  instanceLock: join(
    runtimeDirectory,
    "relay.lock"
  ),

  notificationRecords: join(
    runtimeDirectory,
    "notifications"
  ),

  notificationLog: join(
    runtimeDirectory,
    "notifications.log"
  ),
});
