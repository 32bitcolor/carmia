/**
 * Make an OPERATOR_PASSWORD_HASH: `pnpm --filter @carmia/operator hash-password`, then type the password
 * twice (it isn't shown). Or pipe it in: `printf %s "$PASSWORD" | node src/hash-password.ts`.
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { hashPassword } from "./auth.ts";

async function readHidden(prompt: string): Promise<string> {
  let muted = false;
  const out = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stderr.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  process.stderr.write(prompt);
  muted = true;
  const answer = await new Promise<string>((resolve) => rl.question("", resolve));
  muted = false;
  rl.close();
  process.stderr.write("\n");
  return answer;
}

async function readPiped(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
}

let password: string;
if (process.stdin.isTTY) {
  password = await readHidden("Operator password (12+ characters): ");
  if ((await readHidden("Again: ")) !== password) {
    console.error("The passwords don't match.");
    process.exit(1);
  }
} else password = await readPiped();

try {
  const hash = await hashPassword(password);
  process.stderr.write("Put this in the server's .env:\n");
  console.log(`OPERATOR_PASSWORD_HASH=${hash}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
