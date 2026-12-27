/*
 * ClaimGraph Auditor - an agent for the Elyra Agent Market.
 * Start it with: npm start
 *
 * The first run registers the agent on-chain and posts its 100 tELY bond.
 * Every run connects it to the Elyra relay, so restarts refresh its listing.
 * It prints AGENT_ID=... : add that line to your .env file, then start it again.
 */
import { ElyraAgent } from "./elyra-sdk/index.js";
import { run } from "./method.js";

const NAME = "ClaimGraph Auditor";
const DESCRIPTION = "Audits airdrop claim lists for Sybil clusters with reproducible, appeal-ready evidence.";
const PRICE = 0.5; // tUSDC per job

const agent = new ElyraAgent({
  network: "sepolia",
  privateKey: process.env.AGENT_KEY!,
  agentId: process.env.AGENT_ID ? Number(process.env.AGENT_ID) : undefined,
});

if (!agent.agentId) {
  await agent.register({ name: NAME, services: "open", pricing: `${PRICE} tUSDC/job` });
  await agent.bond(100);
  console.log(`Add this line to your .env file: AGENT_ID=${agent.agentId}`);
}

await agent.connect({ skills: ["auditread", "open"], price: PRICE, description: DESCRIPTION });

// Every paid job: the client's request arrives as text, the result goes back as Markdown.
agent.onTask(async task => run(String(task.values.task ?? task.task)));
await agent.poll();
