"use client";

/** The editor's live course connection (Yjs + Hocuspocus), and its layout and keyboard helpers. */
import { Y, tryReadCourse } from "@carmia/collab";
import { type Course } from "@carmia/schema";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { useEffect, useState, useSyncExternalStore } from "react";
import { share } from "@/lib/structural-share";

export type Status = "connecting" | "connected" | "disconnected";
export interface Peer {
  clientId: number;
  name: string;
  color: string;
  blockId?: string;
}

const PEER_COLORS = ["#e5484d", "#f76b15", "#ffb224", "#30a46c", "#0090ff", "#8e4ec6", "#d6409f", "#12a594"];

/** One connection per course: Yjs doc + Hocuspocus provider + derived course JSON + undo. */
export function useCourseDoc(courseId: string, collabUrl: string, user: { id: string; name: string }) {
  const [doc] = useState(() => new Y.Doc());
  const [course, setCourse] = useState<Course | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [synced, setSynced] = useState(false);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [undo, setUndo] = useState<Y.UndoManager | null>(null);
  const [stack, setStack] = useState({ undo: 0, redo: 0 });

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const lost = (refused = false) => {
      if (over) return;
      setStatus("disconnected");
      clearTimeout(retry);
      if (refused) p.disconnect(); // send nothing more; what's typed meanwhile goes when it's let back in
      retry = setTimeout(() => {
        p.disconnect();
        void p.connect();
      }, 5000);
    };
    const p = new HocuspocusProvider({
      url: collabUrl,
      name: courseId,
      document: doc,
      token: async () => {
        const r = await fetch(`/api/courses/${courseId}/token`);
        if (!r.ok) throw new Error("token");
        return (await r.json()).token as string;
      },
      onStatus: ({ status }) => setStatus(status as Status),
      // The collab server asks for a new token now and then (someone's access may have ended). No token, or closed by
      // the server: say so instead of "Saved", and keep trying, in case it was only the studio restarting.
      onAuthenticationFailed: () => lost(true),
      onClose: () => lost(),
      onSynced: ({ state }) => {
        setSynced(state);
        if (state) clearTimeout(retry), setStatus("connected");
      },
    });
    setProvider(p);
    const color = PEER_COLORS[[...user.id].reduce((n, c) => n + c.charCodeAt(0), 0) % PEER_COLORS.length]!;
    p.setAwarenessField("user", { name: user.name, color });
    const onAwareness = () => {
      const states = p.awareness?.getStates() ?? new Map();
      setPeers(
        [...states.entries()]
          .filter(([id, s]) => id !== doc.clientID && s.user)
          .map(([clientId, s]) => ({ clientId, name: s.user.name, color: s.user.color, blockId: s.blockId })),
      );
    };
    p.awareness?.on("change", onAwareness);
    const root = doc.getMap("course");
    // Unchanged lessons, blocks and theme stay the same objects (structural sharing), so a keystroke
    // re-renders only what it changed, not every lesson row and panel.
    const onChange = () => setCourse((prev) => {
      const next = tryReadCourse(doc);
      return next && prev ? share(prev, next) : next;
    });
    root.observeDeep(onChange);
    // Only local changes are tracked, so undo never reverts a co-editor's work.
    const um = new Y.UndoManager(root, { captureTimeout: 600 });
    const onStack = () => setStack({ undo: um.undoStack.length, redo: um.redoStack.length });
    um.on("stack-item-added", onStack);
    um.on("stack-item-popped", onStack);
    setUndo(um);
    return () => {
      root.unobserveDeep(onChange);
      p.awareness?.off("change", onAwareness);
      um.destroy();
      over = true;
      clearTimeout(retry);
      p.destroy();
    };
  }, [doc, courseId, collabUrl, user.id, user.name]);

  return { doc, course, status, synced, peers, provider, undo, stack };
}

export const isTextTarget = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** True on windows 1024px and wider (Tailwind's lg): the editor's three-column layout. */
export const WIDE = "(min-width: 1024px)";
export function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(WIDE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(WIDE).matches,
    () => true,
  );
}

