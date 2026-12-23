import Link from "next/link";
import { DeletedCaptureActions } from "./DeleteCaptures";

/** Right after deleting: says so, with the way back. */
export function JustDeleted({ kind, id, name }: { kind: "collection" | "screen"; id: string; name: string }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/40 bg-white px-4 py-3 text-sm shadow-sm">
      <p>
        <span className="font-semibold">“{name}” was deleted.</span> It&apos;s in{" "}
        <Link href="/captures/deleted" className="underline underline-offset-2">
          Deleted
        </Link>{" "}
        for 30 days.
      </p>
      <DeletedCaptureActions kind={kind} id={id} name={name} restoreOnly />
    </div>
  );
}
