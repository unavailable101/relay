import {
  requestApproval,
} from "../ipc/client.js";

async function main(): Promise<void> {
  const project = process.argv[2] || "relay-test";

  console.log("Submitting simulated approval...");
  console.log(`Project: ${project}`);
  console.log("Waiting for your Discord response...");

  const startedAt = Date.now();

  const decision = await requestApproval({
    project,
    sessionId: `test-${Date.now()}`,
    command: "echo 'Hello from Relay'",
    reason: "Testing interactive IPC communication.",
  });

  console.log("----------------------------");
  console.log(`Decision: ${decision}`);
  console.log(
    `Elapsed: ${(
      (Date.now() - startedAt) / 1000
    ).toFixed(2)} seconds`
  );
  console.log("----------------------------");

  console.log(
    "Simulation complete. No command was executed."
  );
}

main().catch((error) => {
  console.error("IPC test failed:", error);
  process.exitCode = 1;
});
