import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createCareerServer } from "../lib/career-agent/server";
import { seedCareerDemo } from "../lib/career-agent/demo-store";

delete process.env.BRAINTRUST_API_KEY;
await seedCareerDemo();
const server = createCareerServer();
await server.connect(new StdioServerTransport());
