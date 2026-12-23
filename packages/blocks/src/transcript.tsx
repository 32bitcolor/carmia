import "@carmia/schema/labels/blocks";
import { FileText } from "lucide-react";
import { Rich, useT } from "./core.tsx";

/** An audio or video block's transcript, closed until someone opens it. */
export function Transcript({ html }: { html: string | undefined }) {
  const t = useT();
  if (!html) return null;
  return (
    <details className="cf-transcript">
      <summary>
        <FileText size="1em" aria-hidden /> {t("transcript")}
      </summary>
      <Rich html={html} className="cf-prose" field={["content", "transcript"]} />
    </details>
  );
}
