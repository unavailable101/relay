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
  id: string;
  createdAt: number;
  expiresAt: number;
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

  create(input: ApprovalRequest): {
    request: PendingApproval;
    decision: Promise<ApprovalDecision>;
  } {
    if (this.pending.size >= 50) {
      throw new Error("Too many pending approvals.");
    }

    const createdAt = Date.now();

    const request: PendingApproval = {
      ...input,
      id: randomUUID(),
      createdAt,
      expiresAt: createdAt + this.timeout,
    };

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
    return this.pending.get(id)?.request;
  }

  bindMessage(id: string, messageId: string): boolean {
    const entry = this.pending.get(id);

    if (!entry) {
      return false;
    }

    entry.messageId = messageId;
    return true;
  }

  decide(
    id: string,
    decision: ApprovalDecision,
    messageId: string
  ): boolean {
    const entry = this.pending.get(id);

    if (!entry || entry.messageId !== messageId) {
      return false;
    }

    if (Date.now() >= entry.request.expiresAt) {
      this.cancel(id);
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

  private finish(
    id: string,
    decision: ApprovalDecision
  ): boolean {
    const entry = this.pending.get(id);

    if (!entry) {
      return false;
    }

    this.pending.delete(id);
    clearTimeout(entry.timer);
    entry.resolve(decision);

    return true;
  }
}

export const approvalService = new ApprovalService();
