/**
 * Run axe, and again a moment later while it only finds low contrast: text that's still fading in fails for a moment,
 * a real contrast problem goes on failing. (steady.ts has the same for the specs.)
 */
export async function settled(run) {
  let r = await run();
  for (let i = 0; i < 4 && r.violations.length && r.violations.every((v) => v.id === "color-contrast"); i++) {
    await new Promise((done) => setTimeout(done, 700));
    r = await run();
  }
  return r;
}
/** Violations in a line each: the rule, how many, and the first places. */
export const list = (r) => r.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")}${n.any?.[0]?.data?.contrastRatio ? ` ${n.any[0].data.fgColor} on ${n.any[0].data.bgColor} = ${n.any[0].data.contrastRatio}` : ""}`).join(", ")}`);
