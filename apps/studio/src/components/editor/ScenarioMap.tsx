"use client";

import { BLOCK_SCHEMAS, analyzeScenario, isDecision, isEnding, scenarioEdges, startScene, type BlockOf, type Scene, type ScenarioContent } from "@carmia/schema";
import {
  Background, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, applyNodeChanges, useReactFlow,
  type Connection, type Edge, type FinalConnectionState, type Node, type NodeChange, type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { AlertTriangle, Flag, GitFork, LayoutGrid, MessageSquare, Plus, Split, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { SchemaForm, type FormOps, type JsonSchema, type ScenarioRefs } from "./SchemaForm";
import { useDark } from "../use-dark";
import { useDialog } from "../use-dialog";
import { uid } from "@/lib/uid";

type Content = BlockOf<"scenario">["content"];
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const COL = 330;
const ROW = 230;

/** Columns by distance from the start; unreachable scenes in a last column. */
function layout(c: Content): Record<string, { x: number; y: number }> {
  const out = new Map<string, string[]>();
  for (const e of scenarioEdges(c)) out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  const depth = new Map<string, number>([[startScene(c).id, 0]]);
  const queue = [startScene(c).id];
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of out.get(id) ?? []) if (!depth.has(n) && c.scenes.some((s) => s.id === n)) (depth.set(n, depth.get(id)! + 1), queue.push(n));
  }
  const last = Math.max(0, ...depth.values()) + 1;
  const rows = new Map<number, number>();
  const pos: Record<string, { x: number; y: number }> = {};
  for (const s of c.scenes) {
    const col = depth.get(s.id) ?? last;
    const row = rows.get(col) ?? 0;
    rows.set(col, row + 1);
    pos[s.id] = { x: col * COL, y: row * ROW };
  }
  return pos;
}

const label = (s: Scene, i: number) => s.label?.trim() || `Scene ${i + 1}`;

interface SceneData extends Record<string, unknown> {
  scene: Scene;
  index: number;
  start: boolean;
  unreachable: boolean;
  trapped: boolean;
  speaker?: string;
  conditions: Record<string, string>;
}

function SceneNode({ data, selected }: NodeProps<Node<SceneData>>) {
  const { scene, index, start, unreachable, trapped, speaker, conditions } = data;
  const kind = isEnding(scene) ? "ending" : isDecision(scene) ? "decision" : "scene";
  const ring = trapped ? "border-red-500" : unreachable ? "border-dashed border-ink-3" : selected ? "border-accent" : "border-line";
  const row = "relative flex items-center gap-1.5 rounded-md bg-canvas px-2 py-1 text-[11.5px] text-ink-2";
  const handle = { right: -9, top: "50%", width: 10, height: 10, background: "#3d55e8", border: "2px solid white" };
  return (
    <div className={`w-[250px] rounded-xl border-2 bg-panel shadow-[0_1px_2px_rgb(0_0_0/0.06),0_8px_22px_-10px_rgb(0_0_0/0.25)] ${ring} ${selected ? "ring-4 ring-accent/15" : ""}`}>
      <Handle type="target" position={Position.Left} style={{ width: 10, height: 10, background: "#8a91a3", border: "2px solid white" }} />
      <div className="flex items-center gap-1.5 border-b border-line px-3 py-2">
        {kind === "ending" ? <Flag size={13} className="shrink-0 text-ink-3" /> : kind === "decision" ? <GitFork size={13} className="shrink-0 text-ink-3" /> : <MessageSquare size={13} className="shrink-0 text-ink-3" />}
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold">{label(scene, index)}</span>
        {start && <span className="rounded bg-accent/10 px-1.5 text-[10.5px] font-bold text-pick-ink">START</span>}
        {kind === "ending" && (
          <span className={`rounded px-1.5 text-[10.5px] font-bold ${scene.ending === "good" ? "bg-emerald-100 text-emerald-800" : scene.ending === "bad" ? "bg-red-100 text-red-800" : "bg-shade/5 text-ink-2"}`}>{(scene.ending ?? "ending").toUpperCase()}</span>
        )}
      </div>
      <div className="space-y-1.5 px-3 py-2">
        {speaker && <p className="truncate text-[11px] font-semibold text-ink-3">{speaker}</p>}
        <p className="line-clamp-3 text-[12px] leading-snug text-ink">{plain(scene.text) || <em className="text-ink-3">{kind === "decision" ? "No text: routes straight on" : "No text yet"}</em>}</p>
        {scene.choices.map((c) => (
          <div key={c.id} className={row}>
            <span className="min-w-0 flex-1 truncate">“{c.text}”</span>
            {c.effects.length > 0 && <span className="shrink-0 text-[10.5px] font-semibold text-ink-3">±{c.effects.length}</span>}
            <Handle type="source" position={Position.Right} id={`choice:${c.id}`} style={handle} />
          </div>
        ))}
        {scene.choices.length === 0 &&
          scene.routes.map((r) => (
            <div key={r.id} className={row}>
              <span className="min-w-0 flex-1 truncate">If {conditions[r.id]}</span>
              <Handle type="source" position={Position.Right} id={`route:${r.id}`} style={handle} />
            </div>
          ))}
        {kind === "decision" && (
          <div className={row}>
            <span className="min-w-0 flex-1 truncate italic">Otherwise</span>
            <Handle type="source" position={Position.Right} id="else" style={handle} />
          </div>
        )}
        {(unreachable || trapped) && (
          <p className="flex items-center gap-1 text-[11px] font-semibold text-red-700">
            <AlertTriangle size={11} /> {trapped ? "No way to an ending from here" : "Not reachable from the start"}
          </p>
        )}
      </div>
    </div>
  );
}

const nodeTypes = { scene: SceneNode };

function MapCanvas({ content, ops, readOnly, selected, setSelected }: { content: Content; ops: FormOps; readOnly: boolean; selected: string | null; setSelected: (id: string | null) => void }) {
  const rf = useReactFlow();
  const dark = useDark();
  const problems = useMemo(() => analyzeScenario(content as ScenarioContent), [content]);
  const auto = useMemo(() => layout(content), [content]);
  const start = startScene(content).id;

  const derive = useCallback(
    (sel: string | null): Node<SceneData>[] =>
      content.scenes.map((s, i) => {
        const cast = content.characters.find((c) => c.id === s.characterId);
        return {
          id: s.id,
          type: "scene",
          position: s.pos ?? auto[s.id] ?? { x: 0, y: 0 },
          selected: s.id === sel,
          data: {
            scene: s,
            index: i,
            start: s.id === start,
            unreachable: problems.unreachable.includes(s.id),
            trapped: problems.trapped.includes(s.id),
            speaker: cast ? `${cast.name}${s.emotion !== "neutral" ? ` · ${s.emotion}` : ""}` : s.character?.name,
            conditions: Object.fromEntries(
              s.routes.map((r) => [r.id, `${content.variables.find((v) => v.id === r.variableId)?.name ?? "?"} ${({ gte: "≥", gt: ">", lte: "≤", lt: "<", eq: "=" })[r.op]} ${r.value}`]),
            ),
          },
        };
      }),
    [content, auto, problems, start],
  );
  const [nodes, setNodes] = useState(() => derive(selected));
  const dragging = useRef(false);
  useEffect(() => {
    if (!dragging.current) setNodes(derive(selected));
  }, [derive, selected]);

  const edges: Edge[] = useMemo(
    () =>
      scenarioEdges(content as ScenarioContent)
        .filter((e) => content.scenes.some((s) => s.id === e.to))
        .map((e) => ({
          id: `${e.from}:${e.via}`,
          source: e.from,
          sourceHandle: e.via,
          target: e.to,
          // No labels: each card's rows already say what every link is.
          ariaLabel: `${e.label} → ${content.scenes.find((x) => x.id === e.to)?.label ?? "scene"}`,
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          style: { strokeWidth: 1.6, stroke: e.via.startsWith("choice") ? "var(--color-pick-ink)" : "#8a91a3", strokeDasharray: e.via.startsWith("choice") ? undefined : "5 4" },
          type: "smoothstep",
        })),
    [content],
  );

  /** Structural edits replace the scene list in one validated step (one undo). */
  const write = useCallback(
    (fn: (scenes: Scene[]) => Scene[] | void) => {
      const scenes = structuredClone(content.scenes);
      ops.set(["content", "scenes"], fn(scenes) ?? scenes);
    },
    [content.scenes, ops],
  );
  const link = (scenes: Scene[], from: string, via: string, to: string) => {
    const s = scenes.find((x) => x.id === from);
    if (!s) return;
    if (via.startsWith("choice:")) s.choices.find((c) => c.id === via.slice(7))!.next = to;
    else if (via.startsWith("route:")) s.routes.find((r) => r.id === via.slice(6))!.next = to;
    else s.next = to;
  };

  const onConnect = (c: Connection) => {
    if (readOnly || !c.sourceHandle || c.source === c.target) return;
    write((scenes) => link(scenes, c.source, c.sourceHandle!, c.target));
  };
  // Dropping a new link on empty space creates the scene it leads to.
  const onConnectEnd = (e: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    if (readOnly || state.isValid || !state.fromHandle?.id || !state.fromNode) return;
    const pt = "changedTouches" in e ? e.changedTouches[0]! : e;
    // Dropped anywhere on a card (not just its small input dot): link to that scene.
    const onCard = (document.elementFromPoint(pt.clientX, pt.clientY)?.closest(".react-flow__node") as HTMLElement | null)?.dataset.id;
    if (onCard && onCard !== state.fromNode.id) return write((scenes) => link(scenes, state.fromNode!.id, state.fromHandle!.id!, onCard));
    if (onCard) return;
    const pos = rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
    const id = uid();
    write((scenes) => {
      scenes.push(newScene("scene", id, { x: pos.x, y: pos.y - 40 }));
      link(scenes, state.fromNode!.id, state.fromHandle!.id!, id);
    });
    setSelected(id);
  };
  const onNodesChange = (changes: NodeChange<Node<SceneData>>[]) => {
    setNodes((ns) => applyNodeChanges(changes, ns));
    for (const ch of changes) if (ch.type === "select" && ch.selected) setSelected(ch.id);
  };
  const onNodeDragStop = (_: unknown, __: Node, moved: Node[]) => {
    dragging.current = false;
    if (readOnly) return;
    const at = new Map(moved.map((n) => [n.id, n.position]));
    write((scenes) => scenes.forEach((s) => at.has(s.id) && (s.pos = { x: Math.round(at.get(s.id)!.x), y: Math.round(at.get(s.id)!.y) })));
  };
  const onDelete = ({ nodes: dn, edges: de }: { nodes: Node[]; edges: Edge[] }) => {
    if (readOnly) return;
    const gone = new Set(dn.map((n) => n.id));
    write((scenes) => {
      for (const e of de) {
        const s = scenes.find((x) => x.id === e.source);
        if (!s || !e.sourceHandle) continue;
        if (e.sourceHandle.startsWith("choice:")) s.choices.find((c) => c.id === e.sourceHandle!.slice(7))!.next = "end";
        else if (e.sourceHandle.startsWith("route:")) s.routes = s.routes.filter((r) => r.id !== e.sourceHandle!.slice(6));
        else s.next = undefined;
      }
      const kept = scenes.filter((s) => !gone.has(s.id));
      for (const s of kept) {
        for (const c of s.choices) if (gone.has(c.next)) c.next = "end";
        s.routes = s.routes.filter((r) => !gone.has(r.next));
        if (s.next && gone.has(s.next)) s.next = undefined;
      }
      return kept;
    });
    if (selected && gone.has(selected)) setSelected(null);
  };

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onNodeDragStart={() => (dragging.current = true)}
      onNodeDragStop={onNodeDragStop}
      onConnect={onConnect}
      onConnectEnd={onConnectEnd}
      onDelete={onDelete}
      onBeforeDelete={async ({ nodes: dn, edges: de }) => (readOnly ? false : dn.length < content.scenes.length ? { nodes: dn, edges: de } : false)}
      onPaneClick={() => setSelected(null)}
      nodesDraggable={!readOnly}
      nodesConnectable={!readOnly}
      fitView
      fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
      minZoom={0.2}
      colorMode={dark ? "dark" : "light"}
      proOptions={{ hideAttribution: true }}
      deleteKeyCode={readOnly ? null : ["Delete", "Backspace"]}
    >
      <Background gap={20} size={1.2} color="var(--color-line)" />
      <Controls showInteractive={false} />
      <MiniMap pannable zoomable nodeColor={(n) => ((n.data as SceneData).trapped ? "#ef4444" : isEnding((n.data as SceneData).scene) ? "#10b981" : "#3d55e8")} />
    </ReactFlow>
  );
}

/** With a cast, the old one-off speaker field is hidden (unless this scene still uses it), so there's one way to pick who speaks. */
function sceneSchema(schema: JsonSchema, hideOneOff: boolean): JsonSchema {
  if (!hideOneOff || !schema.properties) return schema;
  const { character: _c, ...rest } = schema.properties;
  void _c;
  return { ...schema, properties: rest };
}

function newScene(kind: "scene" | "decision" | "ending", id: string, pos: { x: number; y: number }): Scene {
  const base = { id, emotion: "neutral" as const, blur: true, speaking: true, choices: [], routes: [], pos };
  if (kind === "decision") return { ...base, label: "Decision", text: "", next: "end" };
  if (kind === "ending") return { ...base, label: "Ending", text: "<p>How it turned out.</p>", ending: "neutral" };
  return { ...base, text: "<p>What happens next?</p>", choices: [{ id: uid(), text: "A response", next: "end", effects: [] }] };
}

/**
 * The scenario map: scenes as cards, choices and routes as links. Drag from a
 * choice's dot to a scene to connect it (or to empty space to create the next
 * scene); drag cards to arrange; Delete removes. The side panel edits the
 * selected scene and the scenario's cast and variables, so everything is also
 * possible by keyboard.
 */
export function ScenarioMap({ block, ops, readOnly, onClose }: { block: BlockOf<"scenario">; ops: FormOps; readOnly: boolean; onClose: () => void }) {
  const content = block.content;
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"scene" | "setup">("scene");
  const [showProblems, setShowProblems] = useState(false);
  const schemas = useMemo(() => {
    const s = z.toJSONSchema(BLOCK_SCHEMAS.scenario.shape.content, { io: "input", unrepresentable: "any" }) as JsonSchema;
    const { scenes, ...rest } = s.properties!;
    return { scene: scenes!.items!, setup: { ...s, properties: rest } as JsonSchema };
  }, []);
  const refs: ScenarioRefs = useMemo(
    () => ({
      scenes: content.scenes.map((s, i) => ({ id: s.id, label: `${i + 1}. ${label(s, i)}` })),
      characters: content.characters.map((c) => ({ id: c.id, name: c.name })),
      variables: content.variables.map((v) => ({ id: v.id, name: v.name })),
    }),
    [content],
  );
  const problems = useMemo(() => analyzeScenario(content as ScenarioContent), [content]);
  const problemList = useMemo(() => {
    const name = (id: string) => refs.scenes.find((s) => s.id === id)?.label ?? id;
    return [
      ...(problems.noEnding ? [{ id: "", text: "There's no ending: add a scene without choices." }] : []),
      ...problems.trapped.map((id) => ({ id, text: `${name(id)}: no way to an ending from here` })),
      ...problems.unreachable.map((id) => ({ id, text: `${name(id)}: not reachable from the start` })),
      ...problems.noFallback.map((id) => ({ id, text: `${name(id)}: decision without an "otherwise"` })),
      ...problems.unknownVariables.map((x) => ({ id: x.scene, text: `${name(x.scene)}: uses a variable that doesn't exist` })),
      ...problems.broken.map((x) => ({ id: x.scene, text: `${name(x.scene)}: a link goes nowhere` })),
    ];
  }, [problems, refs]);
  const index = content.scenes.findIndex((s) => s.id === selected);
  const scene = content.scenes[index];

  const box = useDialog(undefined, { panel: true });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !(e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) && !(e.target as HTMLElement)?.isContentEditable && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const add = (kind: "scene" | "decision" | "ending") => {
    const id = uid();
    const maxX = Math.max(0, ...content.scenes.map((s) => s.pos?.x ?? 0));
    ops.set(["content", "scenes"], [...structuredClone(content.scenes), newScene(kind, id, { x: maxX + COL, y: 0 })]);
    setSelected(id);
    setTab("scene");
  };
  const arrange = () => {
    const pos = layout(content);
    ops.set(["content", "scenes"], content.scenes.map((s) => ({ ...structuredClone(s), pos: pos[s.id] })));
  };
  const btn = "btn-ghost h-8 border border-line px-2.5 text-[12.5px]";

  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label="Scenario map" className="outline-none fixed inset-0 z-40 grid grid-rows-[52px_1fr] bg-panel">
      <header className="flex items-center gap-2 border-b border-line px-3">
        <GitFork size={17} className="text-ink-3" />
        <h2 className="mr-2 truncate text-[14px] font-bold">{content.title || "Scenario"} · map</h2>
        {!readOnly && (
          <>
            <button type="button" className={btn} onClick={() => add("scene")}>
              <Plus size={14} /> Scene
            </button>
            <button type="button" className={btn} onClick={() => add("decision")}>
              <Split size={14} /> Decision
            </button>
            <button type="button" className={btn} onClick={() => add("ending")}>
              <Flag size={14} /> Ending
            </button>
            <button type="button" className={btn} onClick={arrange}>
              <LayoutGrid size={14} /> Arrange
            </button>
          </>
        )}
        <div className="relative ml-auto">
          <button type="button" className={`${btn} ${problemList.length ? "border-red-300 text-red-700" : "text-emerald-700"}`} aria-expanded={showProblems} onClick={() => setShowProblems((v) => !v)}>
            <AlertTriangle size={14} /> {problemList.length ? `${problemList.length} problem${problemList.length === 1 ? "" : "s"}` : "No problems"}
          </button>
          {showProblems && problemList.length > 0 && (
            <ul className="absolute right-0 top-10 z-10 w-[340px] space-y-0.5 rounded-xl border border-line bg-panel p-1.5 shadow-lg">
              {problemList.map((p, i) => (
                <li key={i}>
                  <button type="button" className="w-full rounded-md px-2 py-1.5 text-left text-[12.5px] hover:bg-red-50" onClick={() => (p.id && setSelected(p.id), setTab("scene"), setShowProblems(false))}>
                    {p.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" className="btn-ghost h-8 px-2" aria-label="Close map" onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      <div className="grid min-h-0 grid-cols-[1fr_380px]">
        <div className="min-h-0 bg-canvas">
          <ReactFlowProvider>
            <MapCanvas content={content} ops={ops} readOnly={readOnly} selected={selected} setSelected={(id) => (setSelected(id), id && setTab("scene"))} />
          </ReactFlowProvider>
        </div>
        <aside aria-label="Scenario settings" className="flex min-h-0 flex-col border-l border-line">
          <div className="flex gap-1 border-b border-line px-4 pt-2" role="tablist">
            {(["scene", "setup"] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-2 pb-2 text-[13px] font-semibold ${tab === t ? "border-accent text-ink" : "border-transparent text-ink-3"}`}>
                {t === "scene" ? "Scene" : "Cast and variables"}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <fieldset disabled={readOnly} className="min-w-0 space-y-4">
              {tab === "scene" ? (
                <>
                  <label className="block text-[12px] font-semibold text-ink-2">
                    Scene
                    <select className="mt-1 h-8 w-full rounded-md border border-control bg-panel px-2 text-[13px]" value={selected ?? ""} onChange={(e) => setSelected(e.target.value || null)}>
                      <option value="">Choose a scene…</option>
                      {refs.scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {scene ? (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" className={btn} disabled={startScene(content).id === scene.id} onClick={() => ops.set(["content", "start"], scene.id)}>
                          Make this the start
                        </button>
                        <button
                          type="button"
                          className={`${btn} text-red-700`}
                          disabled={content.scenes.length < 2}
                          onClick={() => {
                            const gone = scene.id;
                            ops.set(
                              ["content", "scenes"],
                              structuredClone(content.scenes)
                                .filter((s) => s.id !== gone)
                                .map((s) => ({ ...s, choices: s.choices.map((c) => (c.next === gone ? { ...c, next: "end" } : c)), routes: s.routes.filter((r) => r.next !== gone), next: s.next === gone ? undefined : s.next })),
                            );
                            setSelected(null);
                          }}
                        >
                          <Trash2 size={13} /> Delete scene
                        </button>
                      </div>
                      <SchemaForm key={scene.id} schema={sceneSchema(schemas.scene, content.characters.length > 0 && !scene.character)} value={scene} path={["content", "scenes", index]} ops={ops} scenario={refs} blockType="scenario" />
                    </>
                  ) : (
                    <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[13px] text-ink-3">Select a scene on the map, or choose one above.</p>
                  )}
                </>
              ) : (
                <SchemaForm schema={schemas.setup} value={content} path={["content"]} ops={ops} scenario={refs} blockType="scenario" />
              )}
            </fieldset>
          </div>
        </aside>
      </div>
    </div>
  );
}
