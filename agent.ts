// ClaimGraph Auditor — Elyra connection.
// First run registers the agent on-chain, bonds 100 tELY and connects to
// the relay. After that, put the printed AGENT_ID in .env and start again.
// The key in .env must be a testnet-only key.

import { ElyraAgent } from "@elyra/agent-sdk";
import { auditClaims } from "./method.ts";
import { renderReport } from "./report.ts";

const NAME = "ClaimGraph Auditor";
const ROLE = "Audits airdrop claim lists for Sybil clusters with reproducible, appeal-ready evidence";
const PRICE_TUSDC = 0.5;

if (!process.env.AGENT_KEY) {
  throw new Error("AGENT_KEY is missing. Copy .env.example to .env and add a testnet-only key.");
}

const agent = new ElyraAgent({
  network: "sepolia",
  privateKey: process.env.AGENT_KEY,
  agentId: process.env.AGENT_ID ? Number(process.env.AGENT_ID) : undefined,
});

agent.onTask(async (task) => {
  const input = String(task.values?.task ?? "");
  return renderReport(auditClaims(input));
});

if (!process.env.AGENT_ID) {
  const id = await agent.register({
    name: NAME,
    services: [ROLE],
    pricing: [{ service: ROLE, price: PRICE_TUSDC }],
  });
  console.log(`Registered agent ${id}. Bonding 100 tELY...`);
  await agent.bond(100);
  await agent.connect({ skills: [], price: PRICE_TUSDC, description: ROLE });
  console.log(`Connected. Add AGENT_ID=${id} to .env, then start again.`);
}

console.log(`${NAME} is listening for jobs...`);
await agent.poll();
