"use client";

import { createPortal } from "react-dom";

import { BlockRenderer, ContinueButton } from "@carmia/blocks";
import { BLOCK_CATALOG, type Block, type BlockType } from "@carmia/schema";
import { ArrowDown, ArrowUp, BookmarkPlus, Check, Copy, GripVertical, Link2, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { BLOCK_ICONS, BlockPicker } from "./BlockPicker";
import { BlockMoreMenu } from "./BlockMoreMenu";
import type { BlockClipboardActions } from "./workspace/use-block-clipboard";

export interface CanvasActions {
  insert: (type: BlockType, index: number) => void;
  move: (blockId: string, toIndex: number) => void;
  duplicate: (blockId: string) => void;
  remove: (blockId: string) => void;
  /** Upload a dropped file into a block that holds one, replacing its file. */
  dropMedia: (blockId: string, file: File) => void;
  cancelUpload: (blockId: string) => void;
  /** Files dropped between blocks: an image, video or audio block for each, at `index`. */
  dropFiles: (files: File[], index: number) => void;
  insertTemplate: (templateId: string, index: number) => void;
  saveTemplate: (blockId: string) => void;
  copyLink: (blockId: string) => void;
}

/** "+" between blocks; opens the block picker. */
function Inserter({ label = "Add block", index, open, setOpen, onPick, onPickTemplate, always, where }: { label?: string; index: number; open: boolean; setOpen: (i: number | null) => void; onPick: (t: BlockType) => void; onPickTemplate: (id: string) => void; always?: boolean; where: string }) {
  return (
    <div className={`ed-inserter ${always ? "ed-inserter--always" : ""}`} data-open={open || undefined}>
      <button type="button" className="ed-inserter__btn" aria-label={always ? undefined : "Insert block here"} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(open ? null : index)}>
        <Plus size={14} strokeWidth={2.5} />
        {always && <span>{label}</span>}
      </button>
      {/* The block library docks to the window's left edge, not under the button: always the same place,
          never below the fold, and it leaves the insertion line in view. A portal, so canvas stacking contexts can't clip it. */}
      {open &&
        createPortal(
          <BlockPicker
            panel={{ where }}
            onClose={() => setOpen(null)}
            onPick={(t) => {
              setOpen(null);
              onPick(t);
            }}
            onPickTemplate={(id) => {
              setOpen(null);
              onPickTemplate(id);
            }}
          />,
          document.body,
        )}
    </div>
  );
}

/** A file uploading into a block. */
export interface Upload {
  name: string;
  progress: number;
}

/** What a dragged file's type can go into (during a drag only types are known, not names). */
const TAKES: Partial<Record<BlockType, RegExp>> = { image: /^image\//, video: /^video\//, "interactive-video": /^video\//, audio: /^audio\//, attachment: /^(?!image\/|video\/|audio\/)/, storyline: /zip/ };

type Drop = { at: number; y: number } | { replace: string };

/**
 * Where dragged files would land: between two blocks (the nearest gap), or, over the middle of a block that
 * holds a file when one of that kind is dragged, into that block (replacing its file).
 */
function dropTarget(e: React.DragEvent, list: HTMLElement, blocks: Map<string, Block>): Drop | null {
  if (!e.dataTransfer.types.includes("Files")) return null;
  const files = [...e.dataTransfer.items].filter((i) => i.kind === "file");
  const els = [...list.querySelectorAll<HTMLElement>(":scope > .ed-block")];
  const top = list.getBoundingClientRect().top;
  const y = e.clientY;
  for (let i = 0; i < els.length; i++) {
    const r = els[i]!.getBoundingClientRect();
    const b = blocks.get(els[i]!.dataset.blockId ?? "");
    if (files.length === 1 && b && y > r.top + r.height * 0.25 && y < r.bottom - r.height * 0.25 && TAKES[b.type]?.test(files[0]!.type)) return { replace: b.id };
    if (y < r.top + r.height / 2) {
      const prev = els[i - 1]?.getBoundingClientRect();
      return { at: i, y: (prev ? (prev.bottom + r.top) / 2 : r.top - 6) - top };
    }
  }
  const last = els[els.length - 1]?.getBoundingClientRect();
  return { at: els.length, y: (last ? last.bottom + 10 : 0) - top };
}

/** Buttons on an unselected block that select it themselves: selecting on the press opens the settings, which moves them. */
const pressOnly = (target: EventTarget) => !!(target as Element).closest?.("[data-press]");

/** Manage-blocks mode: which blocks are ticked, and how to tick one (Shift ticks a range). */
export interface ManageState {
  selected: ReadonlySet<string>;
  toggle: (id: string, range: boolean) => void;
}

/**
 * One block on the canvas. Memoized with stable, id-taking callbacks: typing in a block re-renders that
 * block only (unchanged blocks keep the same object, see structural sharing in editor/CourseWorkspace).
 */
const EditableBlock = memo(function EditableBlock({
  block, index, count, selected, onSelect, actions, onOpenSettings, onDragStart, onDragEnd, pickerOpen, setPickerAt, manage, slide, fileOver, upload, clipboard,
}: {
  block: Block; index: number; count: number; selected: boolean; onSelect: (id: string) => void; actions: CanvasActions; onOpenSettings: () => void;
  onDragStart: (id: string) => void; onDragEnd: (id: string) => void; pickerOpen: boolean; setPickerAt: (i: number | null) => void; manage?: ManageState;
  /** Training Decks: the slide this block starts (0: not shown in a deck), or undefined when it continues one. */
  slide?: number;
  /** A file is being dragged over this media block (dropping replaces its file). */
  fileOver?: boolean;
  /** Its file is uploading (dropped onto the lesson or onto the block). */
  upload?: Upload;
  /** Copy, cut and paste blocks (the toolbar's More menu). */
  clipboard?: BlockClipboardActions;
}) {
  const select = () => onSelect(block.id);
  // A press on a button that selects the block itself (once it's let go) is under way.
  const pressing = useRef(false);
  const controls = useDragControls();
  const meta = BLOCK_CATALOG[block.type];
  const Icon = BLOCK_ICONS[block.type];
  return (
    <Reorder.Item
      value={block.id}
      dragListener={false}
      dragControls={controls}
      as="div"
      // Clicking a block moves focus to it, so only the selected block shows its toolbar.
      tabIndex={-1}
      onDragStart={() => onDragStart(block.id)}
      onDragEnd={() => onDragEnd(block.id)}
      className="ed-block"
      data-selected={selected || undefined}
      data-block-id={block.id}
      data-file-over={fileOver || undefined}
      data-managing={manage ? true : undefined}
      onPointerDownCapture={manage ? undefined : (e) => ((pressing.current = pressOnly(e.target)), !pressing.current && select())}
      onClickCapture={() => void (pressing.current = false)}
      onFocusCapture={manage ? undefined : () => !pressing.current && select()}
      layout="position"
      transition={{ type: "spring", stiffness: 500, damping: 40 }}
    >
      {upload && (
        <div className="ed-upload" role="status" aria-live="polite">
          <span className="ed-upload__name">Uploading {upload.name}</span>
          <span className="ed-upload__pct">{Math.round(upload.progress * 100)}%</span>
          <span className="ed-upload__track" aria-hidden>
            <span style={{ transform: `scaleX(${upload.progress})` }} />
          </span>
          <button type="button" data-press className="ed-upload__cancel" aria-label={`Cancel uploading ${upload.name}`} onClick={() => actions.cancelUpload(block.id)}>
            Cancel
          </button>
        </div>
      )}
      {slide !== undefined && (
        <p className="ed-slide-label" data-off={slide === 0 || undefined}>
          {slide === 0 ? "Not shown in a Training Deck" : `Slide ${slide}`}
          {slide > 0 && block.notes && <span> · notes</span>}
        </p>
      )}
      {manage && (
        // The whole block is one big checkbox while managing (its content can't be edited meanwhile).
        <button
          type="button"
          role="checkbox"
          aria-checked={manage.selected.has(block.id)}
          aria-label={`${meta.label} block ${index + 1}`}
          className="ed-manage-hit"
          data-checked={manage.selected.has(block.id) || undefined}
          onClick={(e) => manage.toggle(block.id, e.shiftKey)}
        >
          <span className="ed-manage-box" aria-hidden>
            {manage.selected.has(block.id) && <Check size={14} strokeWidth={3} />}
          </span>
          <span className="ed-manage-label" aria-hidden>
            <Icon size={13} /> {meta.label}
          </span>
        </button>
      )}
      {!manage && <Inserter where={`Inserts above the ${(BLOCK_CATALOG[block.type]?.label ?? "block").toLowerCase()} block`} index={index} open={pickerOpen} setOpen={setPickerAt} onPick={(t) => actions.insert(t, index)} onPickTemplate={(id) => actions.insertTemplate(id, index)} />}
      {!manage && <div className="ed-toolbar" role="toolbar" aria-label={`${meta.label} block`}>
        <button type="button" className="ed-tool ed-grip" aria-label="Drag to reorder" onPointerDown={(e) => controls.start(e)}>
          <GripVertical size={15} />
        </button>
        <span className="ed-toolbar__label">
          <Icon size={13} /> {meta.label}
        </span>
        <button type="button" className="ed-tool" aria-label="Block settings" onClick={onOpenSettings}>
          <SlidersHorizontal size={14} />
        </button>
        <button type="button" className="ed-tool" aria-label="Move up" disabled={index === 0} onClick={() => actions.move(block.id, index - 1)}>
          <ArrowUp size={14} />
        </button>
        <button type="button" className="ed-tool" aria-label="Move down" disabled={index === count - 1} onClick={() => actions.move(block.id, index + 1)}>
          <ArrowDown size={14} />
        </button>
        <button type="button" className="ed-tool" aria-label="Duplicate" onClick={() => actions.duplicate(block.id)}>
          <Copy size={14} />
        </button>
        <button type="button" className="ed-tool" aria-label="Copy link to block" title="Copy link to block" onClick={() => actions.copyLink(block.id)}>
          <Link2 size={14} />
        </button>
        <button type="button" className="ed-tool" aria-label="Save as template" title="Save as template" onClick={() => actions.saveTemplate(block.id)}>
          <BookmarkPlus size={14} />
        </button>
        {clipboard && <BlockMoreMenu blockId={block.id} label={meta.label} clipboard={clipboard} />}
        <button type="button" className="ed-tool ed-tool--danger" aria-label="Delete" onClick={() => actions.remove(block.id)}>
          <Trash2 size={14} />
        </button>
      </div>}
      {block.type === "continue" ? (
        // The same button learners see, inert here; the note says what it does.
        <div className="cf-continue ed-continue" data-surface="page">
          <ContinueButton gate={block} />
          <p className="ed-continue__note">
            Learners see the blocks below after selecting this
            {block.content.requireAll ? `, once they've completed every activity above${block.content.requireCorrect ? " and answered the knowledge check above correctly" : ""}` : block.content.requireCorrect ? ", once they've answered the knowledge check above correctly" : block.content.requireCompletion ? ", once they've completed the block above" : ""}.
          </p>
        </div>
      ) : (
        <BlockRenderer block={block} />
      )}
    </Reorder.Item>
  );
});

/**
 * The editable lesson: the real renderer, wrapped with selection, a floating
 * toolbar, drag-to-reorder (by the grip) and inserters between blocks.
 */
export function LessonCanvas({
  blocks, selectedId, onSelect, actions, onOpenSettings, pickerAt, setPickerAt, manage, firstSlide, uploads = {}, clipboard, intro = false,
}: {
  /** These blocks come before a quiz. */
  intro?: boolean;
  blocks: Block[]; selectedId: string | null; onSelect: (id: string) => void; actions: CanvasActions; onOpenSettings: () => void;
  pickerAt: number | null; setPickerAt: (i: number | null) => void; manage?: ManageState;
  /** Files uploading into blocks, by block id. */
  uploads?: Record<string, Upload>;
  /** Training Decks: the number of this lesson's first slide (blocks are labeled with the slide they start). */
  firstSlide?: number;
  /** Copy, cut and paste blocks. */
  clipboard?: BlockClipboardActions;
}) {
  // Local order while dragging; committed to the document on drop.
  const ids = blocks.map((b) => b.id);
  const [order, setOrder] = useState(ids);
  const [dragging, setDragging] = useState<string | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    if (!dragging) setOrder(ids);
  }, [key, dragging]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stable for the memoized blocks; reads the order as it is when the drag ends.
  const latest = useRef({ order, ids });
  latest.current = { order, ids };
  const dragEnd = useCallback(
    (id: string) => {
      const to = latest.current.order.indexOf(id);
      setDragging(null);
      if (to !== latest.current.ids.indexOf(id)) actions.move(id, to);
    },
    [actions],
  );
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const visible = order.filter((id) => byId.has(id));
  // Which blocks start a slide (a block joined to the next shares its slide; Continue blocks don't show).
  const slides = new Map<string, number>();
  if (firstSlide !== undefined) {
    let n = firstSlide;
    let open = false;
    for (const id of visible) {
      const b = byId.get(id)!;
      if (b.type === "continue") {
        slides.set(id, 0);
        continue;
      }
      if (!open) slides.set(id, n++);
      open = !!b.style?.joinNext;
    }
  }
  // Files dragged in from the desktop: a line where they'd land, or the media block they'd replace.
  const list = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const dropProps = manage
    ? {}
    : {
        onDragOver: (e: React.DragEvent) => {
          const d = list.current && dropTarget(e, list.current, byId);
          if (!d) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setDrop((was) => (JSON.stringify(was) === JSON.stringify(d) ? was : d));
        },
        onDragLeave: (e: React.DragEvent) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
        },
        onDrop: (e: React.DragEvent) => {
          const d = list.current && dropTarget(e, list.current, byId);
          setDrop(null);
          const files = [...e.dataTransfer.files];
          if (!d || !files.length) return;
          e.preventDefault();
          if ("replace" in d) (onSelect(d.replace), actions.dropMedia(d.replace, files[0]!));
          else actions.dropFiles(files, d.at);
        },
      };
  return (
    <div className="ed-drop" {...dropProps}>
      {drop && "at" in drop && <div className="ed-dropline" style={{ top: drop.y }} aria-hidden />}
      <Reorder.Group ref={list} axis="y" values={visible} onReorder={setOrder} as="div" className="ed-blocks">
        {visible.map((id, i) => (
          <EditableBlock
            key={id}
            block={byId.get(id)!}
            index={i}
            count={visible.length}
            selected={!manage && selectedId === id}
            manage={manage}
            onSelect={onSelect}
            onDragStart={setDragging}
            actions={actions}
            onOpenSettings={onOpenSettings}
            pickerOpen={pickerAt === i}
            setPickerAt={setPickerAt}
            onDragEnd={dragEnd}
            slide={slides.get(id)}
            fileOver={!!drop && "replace" in drop && drop.replace === id}
            upload={uploads[id]}
            clipboard={clipboard}
          />
        ))}
      </Reorder.Group>
      {!manage && <Inserter always label={intro && !blocks.length ? "Add an introduction" : undefined} where={intro ? "Goes above the quiz" : "Adds to the end of the lesson"} index={blocks.length} open={pickerAt === blocks.length} setOpen={setPickerAt} onPick={(t) => actions.insert(t, blocks.length)} onPickTemplate={(id) => actions.insertTemplate(id, blocks.length)} />}
    </div>
  );
}
