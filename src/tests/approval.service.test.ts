import {
  test,
  afterEach,
} from "node:test";

import assert from "node:assert/strict";

import {
  approvalService,
  type ApprovalRequest,
} from "../services/approval.service.js";

function createRequest(): ApprovalRequest {
  return {
    project: "security-test",
    sessionId: "test-session",
    command: "echo hello",
    cwd: "/tmp",
    mode: "simulation",
  };
}

afterEach(() => {
  approvalService.cancelAll();
});

test("accepts a correctly bound approval", async () => {
  const { request, decision } =
    approvalService.create(createRequest());

  assert.equal(
    approvalService.bindMessage(
      request.id,
      "message-1"
    ),
    true
  );

  assert.equal(
    approvalService.decide(
      request.id,
      "allow",
      "message-1"
    ),
    true
  );

  assert.equal(await decision, "allow");
});

test("accepts a correctly bound rejection", async () => {
  const { request, decision } =
    approvalService.create(createRequest());

  approvalService.bindMessage(
    request.id,
    "message-1"
  );

  assert.equal(
    approvalService.decide(
      request.id,
      "deny",
      "message-1"
    ),
    true
  );

  assert.equal(await decision, "deny");
});

test("rejects an incorrect Discord message ID", async () => {
  const { request, decision } =
    approvalService.create(createRequest());

  approvalService.bindMessage(
    request.id,
    "original-message"
  );

  assert.equal(
    approvalService.decide(
      request.id,
      "allow",
      "different-message"
    ),
    false
  );

  approvalService.cancel(request.id);

  assert.equal(await decision, "local");
});

test("rejects decisions before message binding", async () => {
  const { request, decision } =
    approvalService.create(createRequest());

  assert.equal(
    approvalService.decide(
      request.id,
      "allow",
      "unbound-message"
    ),
    false
  );

  approvalService.cancel(request.id);

  assert.equal(await decision, "local");
});

test("prevents rebinding to a different message", () => {
  const { request } =
    approvalService.create(createRequest());

  assert.equal(
    approvalService.bindMessage(
      request.id,
      "original-message"
    ),
    true
  );

  assert.equal(
    approvalService.bindMessage(
      request.id,
      "different-message"
    ),
    false
  );
});

test("prevents approval replay", async () => {
  const { request, decision } =
    approvalService.create(createRequest());

  approvalService.bindMessage(
    request.id,
    "message-1"
  );

  assert.equal(
    approvalService.decide(
      request.id,
      "allow",
      "message-1"
    ),
    true
  );

  assert.equal(await decision, "allow");

  assert.equal(
    approvalService.decide(
      request.id,
      "allow",
      "message-1"
    ),
    false
  );
});

test("prevents decisions after cancellation", async () => {
  const { request, decision } =
    approvalService.create(createRequest());

  approvalService.bindMessage(
    request.id,
    "message-1"
  );

  approvalService.cancel(request.id);

  assert.equal(await decision, "local");

  assert.equal(
    approvalService.decide(
      request.id,
      "allow",
      "message-1"
    ),
    false
  );
});

test("rejects unknown request IDs", () => {
  assert.equal(
    approvalService.decide(
      "unknown-request",
      "allow",
      "message-1"
    ),
    false
  );
});

test("creates independent requests", async () => {
  const first =
    approvalService.create(createRequest());

  const second =
    approvalService.create(createRequest());

  assert.notEqual(
    first.request.id,
    second.request.id
  );

  approvalService.bindMessage(
    first.request.id,
    "message-1"
  );

  approvalService.bindMessage(
    second.request.id,
    "message-2"
  );

  approvalService.decide(
    first.request.id,
    "allow",
    "message-1"
  );

  approvalService.decide(
    second.request.id,
    "deny",
    "message-2"
  );

  assert.equal(await first.decision, "allow");
  assert.equal(await second.decision, "deny");
});

test("freezes the original approval request", () => {
  const { request } =
    approvalService.create(createRequest());

  assert.equal(
    Object.isFrozen(request),
    true
  );
});

test("cancels all pending requests safely", async () => {
  const first =
    approvalService.create(createRequest());

  const second =
    approvalService.create(createRequest());

  approvalService.cancelAll();

  assert.equal(await first.decision, "local");
  assert.equal(await second.decision, "local");
});

test("enforces the maximum pending request limit", () => {
  for (let index = 0; index < 50; index++) {
    approvalService.create(createRequest());
  }

  assert.throws(
    () => approvalService.create(createRequest()),
    /Too many pending approvals/
  );
});

test("expires pending approval requests", async (t) => {
  t.mock.timers.enable({
    apis: ["Date", "setTimeout"],
  });

  const { request, decision } =
    approvalService.create(createRequest());

  approvalService.bindMessage(
    request.id,
    "message-1"
  );

  t.mock.timers.tick(300_001);

  assert.equal(await decision, "local");

  assert.equal(
    approvalService.decide(
      request.id,
      "allow",
      "message-1"
    ),
    false
  );

  assert.equal(
    approvalService.get(request.id),
    undefined
  );
});
