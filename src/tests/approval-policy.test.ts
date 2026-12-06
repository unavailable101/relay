import { test } from "node:test";
import assert from "node:assert/strict";

import {
  isSafeDisplayText,
  containsSensitiveContent,
  isRemoteCommandEligible,
  isRemoteDirectoryEligible,
  isValidSessionId,
  formatApprovalCode,
} from "../security/approval-policy.js";

test("accepts ordinary development commands", () => {
  const commands = [
    "npm run build",
    "git status",
    "git push origin main",
    "touch example.txt",
    "npm install express",
    "python3 main.py",
  ];

  for (const command of commands) {
    assert.equal(
      isRemoteCommandEligible(command),
      true,
      command
    );
  }
});

test("requires local approval for sensitive commands", () => {
  const commands = [
    "cat .env",
    "cat ~/.ssh/id_rsa",
    "cat ~/.npmrc",
    "echo password",
    "export API_KEY=example",
    "echo private_key",
    "cat credentials.json",
  ];

  for (const command of commands) {
    assert.equal(
      isRemoteCommandEligible(command),
      false,
      command
    );
  }
});

test("detects credentials embedded in URLs", () => {
  assert.equal(
    containsSensitiveContent(
      "curl https://user:example@example.com"
    ),
    true
  );
});

test("detects environment variable assignments", () => {
  assert.equal(
    containsSensitiveContent(
      "MY_VALUE=example npm start"
    ),
    true
  );
});

test("rejects multiline commands", () => {
  assert.equal(
    isRemoteCommandEligible(
      "echo first\n echo second"
    ),
    false
  );
});

test("rejects hidden control characters", () => {
  assert.equal(
    isRemoteCommandEligible(
      "echo \u001b[31mhello"
    ),
    false
  );
});

test("rejects bidirectional formatting characters", () => {
  assert.equal(
    isRemoteCommandEligible(
      "echo \u202ehello"
    ),
    false
  );
});

test("rejects zero-width characters", () => {
  assert.equal(
    isRemoteCommandEligible(
      "echo \u200bhello"
    ),
    false
  );
});

test("rejects backtick formatting", () => {
  assert.equal(
    isRemoteCommandEligible(
      "echo `example`"
    ),
    false
  );
});

test("rejects oversized commands", () => {
  assert.equal(
    isRemoteCommandEligible(
      "x".repeat(1001)
    ),
    false
  );
});

test("rejects empty and invalid commands", () => {
  assert.equal(
    isRemoteCommandEligible(""),
    false
  );

  assert.equal(
    isRemoteCommandEligible("   "),
    false
  );

  assert.equal(
    isRemoteCommandEligible(null),
    false
  );
});

test("accepts ordinary absolute directories", () => {
  assert.equal(
    isRemoteDirectoryEligible(
      "/home/user/projects/example"
    ),
    true
  );
});

test("rejects sensitive and relative directories", () => {
  assert.equal(
    isRemoteDirectoryEligible(
      "/home/user/.ssh"
    ),
    false
  );

  assert.equal(
    isRemoteDirectoryEligible(
      "./project"
    ),
    false
  );
});

test("validates session identifiers", () => {
  assert.equal(
    isValidSessionId(
      "019abcde-1234-5678-abcd-123456789abc"
    ),
    true
  );

  assert.equal(
    isValidSessionId("invalid session"),
    false
  );

  assert.equal(
    isValidSessionId(""),
    false
  );
});

test("preserves the original command in code formatting", () => {
  const command = "npm run build";

  assert.equal(
    formatApprovalCode(command),
    "```\nnpm run build\n```"
  );
});

test("refuses unsafe display formatting", () => {
  assert.throws(
    () => formatApprovalCode("```example```"),
    /Unsafe approval display content/
  );
});

test("enforces display length limits", () => {
  assert.equal(
    isSafeDisplayText("hello", 5),
    true
  );

  assert.equal(
    isSafeDisplayText("hello", 4),
    false
  );
});
