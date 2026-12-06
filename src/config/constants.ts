const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

export const limits = Object.freeze({
  approvalTimeout: 5 * MINUTE,
  maximumPendingApprovals: 50,

  ipcConnectionTimeout: 3 * SECOND,
  ipcInitialRequestTimeout: 10 * SECOND,
  ipcApprovalTimeout: 310 * SECOND,

  ipcMaximumRequestBytes: 16_384,
  ipcMaximumResponseBytes: 4096,
  ipcMaximumConnections: 50,

  staleSocketProbeTimeout: 2 * SECOND,

  shutdownGracePeriod: 5 * SECOND,
  shutdownForceCloseDelay: SECOND,
  shutdownDeadline: 10 * SECOND,

  discordRequestTimeout: 10 * SECOND,

  maximumHookPayloadBytes: 65_536,

  notificationRetention: 7 * DAY,

  notificationLogMaximumBytes: 1024 * 1024,
});
