export type LogLevel =
  | "debug"
  | "info"
  | "warn"
  | "error";

type LogValue =
  | string
  | number
  | boolean
  | null;

type LogContext = Record<string, LogValue>;

const levels: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function getMinimumLevel(): LogLevel {
  const configured = process.env.RELAY_LOG_LEVEL
    ?.trim()
    .toLowerCase();

  switch (configured) {
    case "debug":
    case "info":
    case "warn":
    case "error":
      return configured;

    default:
      return "info";
  }
}

function sanitizeText(value: string): string {
  return value.replace(
    /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,
    " "
  );
}

export function formatLog(
  level: LogLevel,
  component: string,
  message: string,
  context?: LogContext
): string {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    component: sanitizeText(component),
    message: sanitizeText(message),
    pid: process.pid,
    ...(context
      ? {
          context: Object.fromEntries(
            Object.entries(context).map(
              ([key, value]) => [
                key,
                typeof value === "string"
                  ? sanitizeText(value)
                  : value,
              ]
            )
          ),
        }
      : {}),
  });
}

export function createLogger(component: string) {
  function write(
    level: LogLevel,
    message: string,
    context?: LogContext
  ): void {
    if (
      levels[level] <
      levels[getMinimumLevel()]
    ) {
      return;
    }

    const entry = formatLog(
      level,
      component,
      message,
      context
    );

    // Always use stderr.
    // Codex hooks reserve stdout for JSON decisions.
    process.stderr.write(entry + "\n");
  }

  return {
    debug(
      message: string,
      context?: LogContext
    ): void {
      write("debug", message, context);
    },

    info(
      message: string,
      context?: LogContext
    ): void {
      write("info", message, context);
    },

    warn(
      message: string,
      context?: LogContext
    ): void {
      write("warn", message, context);
    },

    error(
      message: string,
      context?: LogContext
    ): void {
      write("error", message, context);
    },
  };
}
