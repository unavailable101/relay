const sensitivePattern =
  /password|passwd|secret|token|api[_-]?key|authorization|credential|private[_-]?key|\.env|\.ssh|\.npmrc|\.netrc|\.pem\b|\.aws\b|bearer\b/i;

const unsafeFormatting =
  /[^\x20-\x7e]|`/;

const credentialInUrl =
  /[a-z][a-z0-9+.-]*:\/\/[^/\s]+:[^/\s]+@/i;

const sensitiveAssignment =
  /\b[A-Z_][A-Z0-9_]*\s*=/;

export function isSafeDisplayText(
  value: unknown,
  maximumLength: number
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maximumLength &&
    !unsafeFormatting.test(value)
  );
}

export function containsSensitiveContent(
  value: string
): boolean {
  return (
    sensitivePattern.test(value) ||
    credentialInUrl.test(value) ||
    sensitiveAssignment.test(value)
  );
}

export function isRemoteCommandEligible(
  command: unknown
): command is string {
  return (
    isSafeDisplayText(command, 1000) &&
    !containsSensitiveContent(command)
  );
}

export function isRemoteDirectoryEligible(
  directory: unknown
): directory is string {
  return (
    isSafeDisplayText(directory, 1000) &&
    directory.startsWith("/") &&
    !containsSensitiveContent(directory)
  );
}

export function isValidSessionId(
  sessionId: unknown
): sessionId is string {
  return (
    typeof sessionId === "string" &&
    /^[a-zA-Z0-9_-]{1,256}$/.test(sessionId)
  );
}

export function formatApprovalCode(
  value: string
): string {
  if (!isSafeDisplayText(value, 1000)) {
    throw new Error(
      "Unsafe approval display content."
    );
  }

  return `\`\`\`\n${value}\n\`\`\``;
}
