"use client";

import { setBankField, setBlockField, setCourseFields, setLessonField, type Y } from "@carmia/collab";
import { coursePictures, needsAlt, type CoursePicture } from "@carmia/quality";
import type { Course } from "@carmia/schema";
import { CheckCircle2, Maximize2, Minimize2 } from "lucide-react";
import Link from "next/link";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { Modal } from "../library/Modal";

type Patch = { alt?: string; decorative?: boolean };

/** Change a picture's alt text wherever it is. */
function setPicture(doc: Y.Doc, p: CoursePicture, patch: Patch) {
  const o = p.owner;
  if (o.kind === "cover") return setCourseFields(doc, { cover: { image: patch } } as Parameters<typeof setCourseFields>[1]);
  const path = p.path.split(".").map((s) => (/^\d+$/.test(s) ? Number(s) : s));
  for (const [k, v] of Object.entries(patch)) {
    if (o.kind === "block") setBlockField(doc, o.blockId, [...path, k], v);
    else if (o.kind === "lesson") setLessonField(doc, o.lessonId, [...path, k], v);
    else setBankField(doc, o.bankId, [...path, k], v);
  }
}

/**
 * Every picture in the course next to its alt text, to work straight down the list (an imported Rise course has none).
 * Changes are saved as they're typed, like everywhere in the editor. A picture stays in the list once it's done, so
 * nothing moves while someone is typing.
 */
export function AltTextDialog({ doc, course, readOnly, onError, onShow, onClose }: { doc: Y.Doc; course: Course; readOnly: boolean; onError: (e: unknown) => void; onShow: (lessonId?: string, blockId?: string) => void; onClose: () => void }) {
  const pictures = useMemo(() => coursePictures(course), [course]);
  const left = pictures.filter(needsAlt).length;
  const [needed, setNeeded] = useState(() => new Set(pictures.filter(needsAlt).map((p) => p.key)));
  const [all, setAll] = useState(needed.size === 0);
  const shown = all ? pictures : pictures.filter((p) => needed.has(p.key) || needsAlt(p));
  const list = useRef<HTMLOListElement>(null);

  // Rows compare by what they show, so typing in one doesn't draw the others again: they reach the latest through here.
  const latest = useRef({ pictures, onError, onShow, onClose });
  latest.current = { pictures, onError, onShow, onClose };
  const change = useCallback((key: string, patch: Patch, alsoSame = false) => {
    const { pictures, onError } = latest.current;
    const p = pictures.find((x) => x.key === key);
    if (!p) return;
    try {
      doc.transact(() => {
        for (const x of alsoSame ? pictures.filter((x) => x.key !== key && x.src === p.src && needsAlt(x)) : [p]) setPicture(doc, x, patch);
      });
    } catch (e) {
      onError(e);
    }
  }, [doc]);
  const show = useCallback((key: string) => {
    const { pictures, onShow, onClose } = latest.current;
    const o = pictures.find((x) => x.key === key)?.owner;
    onClose();
    if (o && "lessonId" in o) onShow(o.lessonId, "blockId" in o ? o.blockId : undefined);
  }, []);
  const next = useCallback((from: HTMLTextAreaElement) => {
    const boxes = [...(list.current?.querySelectorAll<HTMLTextAreaElement>("textarea:not(:disabled)") ?? [])];
    const to = boxes[boxes.indexOf(from) + 1];
    to?.focus();
    to?.closest("li")?.scrollIntoView({ block: "nearest" });
  }, []);

  const unanswered = new Map<string, number>();
  for (const p of pictures) if (needsAlt(p)) unanswered.set(p.src, (unanswered.get(p.src) ?? 0) + 1);

  return (
    <Modal
      title="Alt text"
      onClose={onClose}
      width={820}
      footer={
        <>
          <p className="mr-auto flex items-center gap-1.5 text-[13px] text-ink-2" role="status">
            {left ? `${left} of ${pictures.length} picture${pictures.length === 1 ? "" : "s"} still need${left === 1 ? "s" : ""} alt text` : <><CheckCircle2 size={15} className="text-emerald-700" aria-hidden /> Every picture is described or decorative</>}
          </p>
          <button type="button" className="btn-primary h-9" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[13.5px] text-ink-2">
          Say what each picture shows and why it&apos;s there, in a sentence, for people who can&apos;t see it. Mark it decorative if it adds nothing to the words around it. <Link href="/help/accessibility" target="_blank" className="underline underline-offset-2">More about alt text</Link>
        </p>
        <div className="flex gap-1" role="group" aria-label="Pictures to show">
          {([[false, "Need alt text"], [true, `All pictures (${pictures.length})`]] as const).map(([v, label]) => (
            <button key={label} type="button" aria-pressed={all === v} className={`h-8 rounded-lg px-3 text-[13px] font-semibold ${all === v ? "bg-accent/10 text-accent" : "text-ink-2 hover:bg-black/[0.04]"}`} onClick={() => (setAll(v), setNeeded(new Set(pictures.filter(needsAlt).map((p) => p.key))))}>
              {label}
            </button>
          ))}
        </div>
        {shown.length ? (
          <ol ref={list} className="divide-y divide-line rounded-xl border border-line">
            {shown.map((p) => (
              <Row key={p.key} id={p.key} src={p.src} alt={p.alt} decorative={p.decorative} lesson={p.lesson} place={p.place} near={p.near} canShow={"lessonId" in p.owner} same={p.alt.trim() && !p.decorative ? (unanswered.get(p.src) ?? 0) : 0} readOnly={readOnly} change={change} show={show} next={next} />
            ))}
          </ol>
        ) : (
          <p className="rounded-xl border border-line px-4 py-8 text-center text-sm text-ink-2">{pictures.length ? "Every picture is described or decorative." : "This course has no pictures."}</p>
        )}
      </div>
    </Modal>
  );
}

const Row = memo(function Row({ id, src, alt, decorative, lesson, place, near, canShow, same, readOnly, change, show, next }: { id: string; src: string; alt: string; decorative: boolean; lesson: string; place: string; near: string; canShow: boolean; /** Other places with this picture that still need alt text. */ same: number; readOnly: boolean; change: (key: string, patch: Patch, alsoSame?: boolean) => void; show: (key: string) => void; next: (from: HTMLTextAreaElement) => void }) {
  const [big, setBig] = useState(false);
  const done = decorative || !!alt.trim();
  const name = `${place}${lesson && lesson !== "Cover" ? `, ${lesson}` : ""}`;
  return (
    <li className={`flex gap-4 p-3 ${big ? "flex-col" : "max-sm:flex-col"}`}>
      <button type="button" className={`group relative shrink-0 overflow-hidden rounded-lg border border-line bg-canvas ${big ? "w-full" : "h-28 w-40"}`} onClick={() => setBig(!big)} aria-expanded={big} aria-label={`${big ? "Smaller" : "Larger"} picture: ${name}`}>
        {/* The alt text being written is right beside it. */}
        <img src={src} alt="" loading="lazy" decoding="async" className={big ? "mx-auto max-h-[55vh] w-auto max-w-full object-contain" : "size-full object-contain"} />
        <span className="absolute right-1.5 bottom-1.5 grid size-6 place-items-center rounded-md bg-white/90 text-ink-2 shadow-sm" aria-hidden>
          {big ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </span>
      </button>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="flex items-center gap-1.5 text-[12.5px]">
          {done && <CheckCircle2 size={14} className="shrink-0 text-emerald-700" role="img" aria-label="Done" />}
          <span className="min-w-0 truncate">
            <span className="font-semibold">{place}</span>
            {lesson !== "Cover" && <span className="text-ink-3"> · {lesson}</span>}
          </span>
          {canShow && (
            <button type="button" className="ml-auto shrink-0 text-ink-2 underline underline-offset-2" onClick={() => show(id)} aria-label={`Show in course: ${name}`}>
              Show in course
            </button>
          )}
        </p>
        {near && <p className="truncate text-[12.5px] text-ink-3">With: “{near}”</p>}
        <textarea
          className="field min-h-0 resize-none py-1.5 text-[13.5px]"
          rows={2}
          value={decorative ? "" : alt}
          disabled={decorative || readOnly}
          placeholder={decorative ? "Decorative: screen readers skip it" : "Describe the picture"}
          aria-label={`Alt text: ${name}`}
          onChange={(e) => change(id, { alt: e.target.value.replace(/\s*\n\s*/g, " ") })}
          onKeyDown={(e) => {
            // One line of words: Enter goes on to the next picture.
            if (e.key === "Enter" && !e.nativeEvent.isComposing) (e.preventDefault(), next(e.currentTarget));
          }}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={decorative} disabled={readOnly} onChange={(e) => change(id, { decorative: e.target.checked })} aria-label={`Decorative: ${name}`} /> Decorative
          </label>
          {same > 0 && !readOnly && (
            <button type="button" className="underline underline-offset-2" onClick={() => change(id, { alt }, true)}>
              Use for the {same === 1 ? "other place" : `${same} other places`} with this picture
            </button>
          )}
        </div>
      </div>
    </li>
  );
});
