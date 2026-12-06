import { randomUUID } from "node:crypto";

export type ApprovalDecision =
  | "allow"
  | "deny"
  | "local";

export interface ApprovalRequest {
  project: string;
  sessionId: string;
  command: string;
  reason?: string;
  cwd?: string;
  mode?: "simulation" | "codex";
}

export interface PendingApproval extends ApprovalRequest {
  readonly id: string;
  readonly createdAt: number;
  readonly expiresAt: number;
}

interface ApprovalEntry {
  request: PendingApproval;
  messageId?: string;
  resolve: (decision: ApprovalDecision) => void;
  timer: ReturnType<typeof setTimeout>;
}

class ApprovalService {
  private readonly pending =
    new Map<string, ApprovalEntry>();

  private readonly timeout = 5 * 60 * 1000;
  private readonly maximumPending = 50;

  create(input: ApprovalRequest): {
    request: PendingApproval;
    decision: Promise<ApprovalDecision>;
  } {
    this.removeExpired();

    if (this.pending.size >= this.maximumPending) {
      throw new Error("Too many pending approvals.");
    }

    const createdAt = Date.now();

    const request: PendingApproval = Object.freeze({
      ...input,
      id: randomUUID(),
      createdAt,
      expiresAt: createdAt + this.timeout,
    });

    const decision = new Promise<ApprovalDecision>(
      (resolve) => {
        const timer = setTimeout(() => {
          this.cancel(request.id);
        }, this.timeout);

        this.pending.set(request.id, {
          request,
          resolve,
          timer,
        });
      }
    );

    return { request, decision };
  }

  get(id: string): PendingApproval | undefined {
    const entry = this.getActiveEntry(id);

    return entry?.request;
  }

  bindMessage(id: string, messageId: string): boolean {
    const entry = this.getActiveEntry(id);

    if (!entry || !messageId) {
      return false;
    }

    // A request must not be associated with
    // a different Discord message after binding.
    if (entry.messageId !== undefined) {
      return entry.messageId === messageId;
    }

    entry.messageId = messageId;

    return true;
  }

  decide(
    id: string,
    decision: ApprovalDecision,
    messageId: string
  ): boolean {
    if (
      decision !== "allow" &&
      decision !== "deny" &&
      decision !== "local"
    ) {
      return false;
    }

    const entry = this.getActiveEntry(id);

    if (
      !entry ||
      !entry.messageId ||
      entry.messageId !== messageId
    ) {
      return false;
    }

    return this.finish(id, decision);
  }

  cancel(id: string): boolean {
    return this.finish(id, "local");
  }

  cancelAll(): void {
    for (const id of this.pending.keys()) {
      this.cancel(id);
    }
  }

  private getActiveEntry(
    id: string
  ): ApprovalEntry | undefined {
    const entry = this.pending.get(id);

    if (!entry) {
      return undefined;
    }

    if (Date.now() >= entry.request.expiresAt) {
      this.cancel(id);

      return undefined;
    }

    return entry;
  }

  private removeExpired(): void {
    for (const id of this.pending.keys()) {
      this.getActiveEntry(id);
    }
  }

  private finish(
    id: string,
    decision: ApprovalDecision
  ): boolean {
    const entry = this.pending.get(id);

    if (!entry) {
      return false;
    }

    // Remove the request before resolving the
    // promise to prevent duplicate decisions.
    this.pending.delete(id);

    clearTimeout(entry.timer);

    entry.resolve(decision);

    return true;
  }
}

export const approvalService = new ApprovalService();
