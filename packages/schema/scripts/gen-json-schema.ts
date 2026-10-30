// Emits JSON Schema for the course document (used by MCP tool definitions and external validators).
import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { Block, Course } from "../src/index.ts";

mkdirSync(new URL("../dist", import.meta.url), { recursive: true });
for (const [name, schema] of [["course", Course], ["block", Block]] as const) {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  writeFileSync(new URL(`../dist/${name}.schema.json`, import.meta.url), JSON.stringify(json, null, 2));
  console.log(`dist/${name}.schema.json`);
}
