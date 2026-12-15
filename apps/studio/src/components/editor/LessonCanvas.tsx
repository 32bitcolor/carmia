"use client";

import { BlockRenderer, ContinueButton } from "@courseforge/blocks";
import { BLOCK_CATALOG, type Block, type BlockType } from "@courseforge/schema";
import { ArrowDown, ArrowUp, BookmarkPlus, Check, Copy, GripVertical, Link2, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { AnimatePresence, Reorder, useDragControls } from "motion/react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { BLOCK_ICONS, BlockPicker } from "./BlockPicker";

export interface CanvasActions {
  insert: (type: BlockType, index: number) => void;
  move: (blockId: string, toIndex: number) => void;
  duplicate: (blockId: string) => void;
  remove: (blockId: string) => void;
  /** Upload a dropped image file into an image block. */
  dropImage: (blockId: string, file: File) => void;
  insertTemplate: (templateId: string, index: number) => void;
  saveTemplate: (blockId: string) => void;
  copyLink: (blockId: string) => void;
}

/** "+" between blocks; opens the block picker. */
function Inserter({ index, open, setOpen, onPick, onPickTemplate, always }: { index: number; open: boolean; setOpen: (i: number | null) => void; onPick: (t: BlockType) => void; onPickTemplate: (id: string) => void; always?: boolean }) {
  return (
    <div className={`ed-inserter ${always ? "ed-inserter--always" : ""}`} data-open={open || undefined}>
      <button type="button" className="ed-inserter__btn" aria-label={always ? undefined : "Insert block here"} aria-expanded={open} onClick={() => setOpen(open ? null : index)}>
        <Plus size={14} strokeWidth={2.5} />
        {always && <span>Add block</span>}
      </button>
      <AnimatePresence>
        {open && (
          <div className="ed-inserter__menu">
            <BlockPicker
              onClose={() => setOpen(null)}
              onPick={(t) => {
                setOpen(null);
                onPick(t);
              }}
              onPickTemplate={(id) => {
                setOpen(null);
                onPickTemplate(id);
              }}
            />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Manage-blocks mode: which blocks are ticked, and how to tick one (Shift ticks a range). */
export interface ManageState {
  selected: ReadonlySet<string>;
  toggle: (id: string, range: boolean) => void;
}

/**
 * One block on the canvas. Memoised with stable, id-taking callbacks: typing in a block re-renders that
 * block only (unchanged blocks keep the same object, see structural sharing in CourseWorkspace).
 */
const EditableBlock = memo(function EditableBlock({
  block, index, count, selected, onSelect, actions, onOpenSettings, onDragStart, onDragEnd, pickerOpen, setPickerAt, manage, slide,
}: {
  block: Block; index: number; count: number; selected: boolean; onSelect: (id: string) => void; actions: CanvasActions; onOpenSettings: () => void;
  onDragStart: (id: string) => void; onDragEnd: (id: string) => void; pickerOpen: boolean; setPickerAt: (i: number | null) => void; manage?: ManageState;
  /** Training Decks: the slide this block starts (0: not shown in a deck), or undefined when it continues one. */
  slide?: number;
}) {
  const select = () => onSelect(block.id);
  const controls = useDragControls();
  const [fileOver, setFileOver] = useState(false);
  const meta = BLOCK_CATALOG[block.type];
  const acceptsImage = block.type === "image";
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
      onDragOver={(e: React.DragEvent) => {
        if (acceptsImage && e.dataTransfer.types.includes("Files")) (e.preventDefault(), setFileOver(true));
      }}
      onDragLeave={() => setFileOver(false)}
      onDrop={(e: React.DragEvent) => {
        const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/"));
        setFileOver(false);
        if (acceptsImage && f) (e.preventDefault(), select(), actions.dropImage(block.id, f));
      }}
      onPointerDownCapture={manage ? undefined : select}
      onFocusCapture={manage ? undefined : select}
      layout="position"
      transition={{ type: "spring", stiffness: 500, damping: 40 }}
    >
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
      {!manage && <Inserter index={index} open={pickerOpen} setOpen={setPickerAt} onPick={(t) => actions.insert(t, index)} onPickTemplate={(id) => actions.insertTemplate(id, index)} />}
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
            {block.content.requireCorrect ? ", once they've answered the knowledge check above correctly" : block.content.requireCompletion ? ", once they've completed the block above" : ""}.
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
  blocks, selectedId, onSelect, actions, onOpenSettings, pickerAt, setPickerAt, manage, firstSlide,
}: {
  blocks: Block[]; selectedId: string | null; onSelect: (id: string) => void; actions: CanvasActions; onOpenSettings: () => void;
  pickerAt: number | null; setPickerAt: (i: number | null) => void; manage?: ManageState;
  /** Training Decks: the number of this lesson's first slide (blocks are labelled with the slide they start). */
  firstSlide?: number;
}) {
  // Local order while dragging; committed to the document on drop.
  const ids = blocks.map((b) => b.id);
  const [order, setOrder] = useState(ids);
  const [dragging, setDragging] = useState<string | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    if (!dragging) setOrder(ids);
  }, [key, dragging]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stable for the memoised blocks; reads the order as it is when the drag ends.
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
  return (
    <>
      <Reorder.Group axis="y" values={visible} onReorder={setOrder} as="div" className="ed-blocks">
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
          />
        ))}
      </Reorder.Group>
      {!manage && <Inserter always index={blocks.length} open={pickerAt === blocks.length} setOpen={setPickerAt} onPick={(t) => actions.insert(t, blocks.length)} onPickTemplate={(id) => actions.insertTemplate(id, blocks.length)} />}
    </>
  );
}
