/** The data in an MCP answer. A sentence for the assistant may come before it, or in a part of its own after it. */
export function answerData(content) {
  for (const { text } of content) {
    const i = text?.search(/[{[]/) ?? -1;
    if (i < 0) continue;
    try { return JSON.parse(text.slice(i)); } catch { /* the next part, then */ }
  }
  return null;
}
