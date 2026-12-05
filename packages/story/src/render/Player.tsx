import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Project } from "../schema.ts";
import { StoryRuntime, type Effect, type Snapshot } from "../engine/runtime.ts";
import { Stage } from "./Stage.tsx";
import { useRuntime } from "./use-runtime.ts";

/**
 * The Modern player (spec §9): title bar, sidebar menu, prev/next/submit,
 * play/pause and seekbar, accessibility settings, resume prompt, and the
 * Ctrl+Alt player shortcuts (spec §10). Labels are the English text labels.
 */

export const LABELS = {
  menu: "Menu",
  prev: "Prev",
  next: "Next",
  submit: "Submit",
  play: "Play",
  pause: "Pause",
  seek: "Seekbar",
  settings: "Accessibility settings",
  zoomToFit: "Zoom to fit",
  accessibleText: "Accessible text",
  keyboardShortcuts: "Keyboard shortcuts",
  shortcutsTitle: "Keyboard shortcuts",
  close: "Close",
  resumeTitle: "Resume",
  resumePrompt: "Would you like to resume where you left off?",
  yes: "Yes",
  no: "No",
  replay: "Replay slide",
  sidebar: "Toggle sidebar",
};

const SHORTCUTS: Array<[string, string]> = [
  ["Ctrl+Alt+Z", "Zoom to fit"],
  ["Ctrl+Alt+T", "Accessible text"],
  ["Ctrl+Alt+M", "Mute/unmute"],
  ["Ctrl+Alt+C", "Captions"],
  ["Ctrl+Alt+R", "Replay slide"],
  ["Ctrl+Alt+P", "Play/pause"],
  ["Ctrl+Alt+,", "Previous slide"],
  ["Ctrl+Alt+.", "Next slide"],
  ["Ctrl+Alt+S", "Submit"],
  ["Ctrl+Alt+F", "Full-screen"],
  ["Ctrl+Alt+A", "Background audio"],
];

export interface PlayerProps {
  project: Project;
  /** Where resume data lives; null disables saving (e.g. preview). */
  storageKey?: string | null;
  /** Host hooks: LMS adapters plug in here (Phase 5). */
  onEffect?: (e: Effect, rt: StoryRuntime) => void;
  /** Start somewhere other than the starting scene (preview a slide). */
  startSlide?: string;
}

function load(key: string | null): Snapshot | null {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Snapshot) : null;
  } catch {
    return null;
  }
}

function save(key: string | null, s: Snapshot) {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(s));
  } catch {
    /* storage can be unavailable; resume just won't work */
  }
}

export function Player({ project, storageKey, onEffect, startSlide }: PlayerProps) {
  const key = storageKey === undefined ? `storyforge:${project.id}` : storageKey;
  const rt = useMemo(() => new StoryRuntime(project, { viewport: () => ({ width: innerWidth, height: innerHeight }) }), [project]);
  const [resumeOffer, setResumeOffer] = useState<Snapshot | null>(null);
  const [started, setStarted] = useState(false);

  // Launch: resume prompt / always / never (spec §9).
  useEffect(() => {
    const snap = startSlide ? null : load(key);
    const mode = project.player.resume;
    if (snap && mode === "always") {
      rt.restore(snap);
      setStarted(true);
    } else if (snap && mode === "prompt" && snap.slide) setResumeOffer(snap);
    else {
      rt.start(startSlide);
      setStarted(true);
    }
  }, [rt, key, project.player.resume, startSlide]);

  useClock(rt, started && !resumeOffer);
  useEffects(rt, key, onEffect);

  return (
    <PlayerChrome rt={rt}>
      {resumeOffer && (
        <div className="sf-modal-back">
          <div className="sf-modal" role="alertdialog" aria-modal="true" aria-labelledby="sf-resume-title" aria-describedby="sf-resume-text">
            <h2 id="sf-resume-title">{LABELS.resumeTitle}</h2>
            <p id="sf-resume-text">{LABELS.resumePrompt}</p>
            <div className="sf-modal-actions">
              <button
                type="button"
                className="sf-btn sf-btn-primary"
                autoFocus
                onClick={() => {
                  rt.restore(resumeOffer);
                  setResumeOffer(null);
                  setStarted(true);
                }}
              >
                {LABELS.yes}
              </button>
              <button
                type="button"
                className="sf-btn"
                onClick={() => {
                  rt.start();
                  setResumeOffer(null);
                  setStarted(true);
                }}
              >
                {LABELS.no}
              </button>
            </div>
          </div>
        </div>
      )}
    </PlayerChrome>
  );
}

/** Drive timelines from requestAnimationFrame; background tabs still count elapsed time on return. */
function useClock(rt: StoryRuntime, on: boolean) {
  useEffect(() => {
    if (!on) return;
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      rt.tick(Math.min(now - last, 250));
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [rt, on]);
}

/** Perform the engine's effects and save resume data when the slide changes. */
function useEffects(rt: StoryRuntime, key: string | null, onEffect?: PlayerProps["onEffect"]) {
  useEffect(() => {
    let slide = "";
    return rt.subscribe(() => {
      for (const e of rt.drainEffects()) {
        onEffect?.(e, rt);
        switch (e.type) {
          case "openUrl":
            if (/^(https?:|mailto:)/i.test(e.url)) window.open(e.url, e.window === "current" ? "_self" : "_blank", "noopener");
            break;
          case "sendEmail":
            window.open(`mailto:${encodeURIComponent(e.to)}`, "_self");
            break;
          case "setFocus":
            queueMicrotask(() => (document.querySelector(`[data-sf-obj="${CSS.escape(e.object)}"]`) as HTMLElement | null)?.focus());
            break;
          case "printSlide":
            window.print();
            break;
          case "executeJavaScript":
            // The sandboxed JavaScript bridge (GetPlayer, object()) arrives in Phase 8.
            console.info("[storyforge] Execute JavaScript is not supported yet");
            break;
        }
      }
      const s = rt.snapshot();
      if (s.slide !== slide) {
        slide = s.slide;
        save(key, s);
      }
    });
  }, [rt, key, onEffect]);
}

export function PlayerChrome({ rt, children }: { rt: StoryRuntime; children?: React.ReactNode }) {
  useRuntime(rt);
  const p = rt.project;
  const ps = p.player;
  // Phones start with the menu collapsed (it overlays the slide there).
  const [sidebar, setSidebar] = useState(() => !ps.sidebarCollapsed && !(typeof matchMedia !== "undefined" && matchMedia("(max-width: 720px)").matches));
  const [settings, setSettings] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [keys, setKeys] = useState(true);
  const zoom = rt.getVar("Player.ZoomToFit") === true;
  const cur = rt.currentSlide;
  const view = rt.view()[0];
  const base = view?.layers[0];
  const nav = cur?.slide.props.nav;
  const rootRef = useRef<HTMLDivElement>(null);

  // Player shortcuts (Ctrl+Alt+…, Shift+? lists them); other keys go to slide key-press triggers.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && keys) {
        const k = e.key.toLowerCase();
        const act: Record<string, () => void> = {
          z: () => rt.setVar("Player.ZoomToFit", !zoom),
          t: () => rt.setVar("Player.AccessibleText", !(rt.getVar("Player.AccessibleText") === true)),
          c: () => rt.setVar("Player.DisplayCaptions", !(rt.getVar("Player.DisplayCaptions") === true)),
          r: () => cur && rt.goTo(cur.slide.id),
          p: () => rt.togglePlay(),
          ",": () => nav?.prev && rt.click("player:prev"),
          ".": () => nav?.next && rt.click("player:next"),
          s: () => nav?.submit && rt.click("player:submit"),
          f: () => (document.fullscreenElement ? document.exitFullscreen() : rootRef.current?.requestFullscreen()),
        };
        if (act[k]) {
          e.preventDefault();
          act[k]!();
        }
        return;
      }
      if (e.key === "?" && e.shiftKey && keys) {
        setShortcuts(true);
        return;
      }
      if (e.key === "Escape") {
        setSettings(false);
        setShortcuts(false);
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, .sf-chrome-control")) return;
      const combo = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && e.key.length > 1 && "Shift", e.metaKey && "Meta", e.key === " " ? "Space" : e.key].filter(Boolean).join("+");
      const focused = target?.closest("[data-sf-obj]")?.getAttribute("data-sf-obj") ?? undefined;
      rt.key(combo, focused);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [rt, keys, zoom, cur, nav]);

  const style = { "--sf-accent": ps.colors.accent ?? (ps.colors.theme === "dark" ? "#6ea8ff" : "#2f6fde") } as CSSProperties;
  const chrome = !zoom;
  const showSidebar = chrome && ps.menu && sidebar;
  const duration = base?.layer.duration ?? 0;
  const seekDisabled = ps.seekbar === "readOnly" || (ps.seekbar === "dragAfterCompletion" && !rt.baseEnded());

  return (
    <div className={`sf-player sf-${ps.colors.theme}${ps.sidebar === "right" ? " sf-sidebar-right" : ""}${zoom ? " sf-zoom" : ""}`} style={style} ref={rootRef} lang={p.locale} dir={rt.getVar("Player.LanguageIsRightToLeft") ? "rtl" : undefined}>
      {chrome && ps.title && (
        <header className="sf-topbar">
          {ps.menu && (
            <button type="button" className="sf-icon-btn sf-chrome-control" aria-label={LABELS.sidebar} aria-expanded={sidebar} aria-controls="sf-sidebar" onClick={() => setSidebar((s) => !s)}>
              <MenuIcon />
            </button>
          )}
          <h1 className="sf-title">{p.title}</h1>
          <div className="sf-topbar-end">
            <button type="button" className="sf-icon-btn sf-chrome-control" aria-label={LABELS.settings} aria-expanded={settings} aria-haspopup="true" onClick={() => setSettings((s) => !s)}>
              <GearIcon />
            </button>
            {settings && (
              <div className="sf-popover" role="group" aria-label={LABELS.settings}>
                <Toggle label={LABELS.zoomToFit} on={zoom} onChange={(v) => rt.setVar("Player.ZoomToFit", v)} />
                <Toggle label={LABELS.accessibleText} on={rt.getVar("Player.AccessibleText") === true} onChange={(v) => rt.setVar("Player.AccessibleText", v)} />
                <Toggle label={LABELS.keyboardShortcuts} on={keys} onChange={setKeys} />
              </div>
            )}
          </div>
        </header>
      )}
      <div className="sf-body">
        {showSidebar && (
          <nav id="sf-sidebar" className="sf-sidebar" aria-label={LABELS.menu}>
            <Menu rt={rt} onPick={() => matchMedia("(max-width: 720px)").matches && setSidebar(false)} />
          </nav>
        )}
        <main className="sf-main">
          <Stage rt={rt} label={cur?.slide.title} />
          {zoom && (
            <button type="button" className="sf-unzoom sf-chrome-control" onClick={() => rt.setVar("Player.ZoomToFit", false)}>
              {LABELS.zoomToFit} ✕
            </button>
          )}
        </main>
      </div>
      {chrome && (
        <footer className="sf-controls">
          <button type="button" className="sf-icon-btn sf-chrome-control" aria-label={base?.playing ? LABELS.pause : LABELS.play} onClick={() => rt.togglePlay()}>
            {base?.playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          {ps.seekbar !== "off" && (
            <input
              className="sf-seek sf-chrome-control"
              type="range"
              aria-label={LABELS.seek}
              min={0}
              max={duration}
              step={100}
              value={base?.time ?? 0}
              disabled={seekDisabled}
              aria-valuetext={`${fmt(base?.time ?? 0)} of ${fmt(duration)}`}
              onChange={(e) => rt.seek(Number(e.target.value))}
              style={{ "--sf-progress": `${duration ? ((base?.time ?? 0) / duration) * 100 : 0}%` } as CSSProperties}
            />
          )}
          <span className="sf-spacer" />
          {nav?.prev && (
            <button type="button" className="sf-btn sf-chrome-control" onClick={() => rt.click("player:prev")}>
              ‹ {LABELS.prev}
            </button>
          )}
          {nav?.next && (
            <button type="button" className="sf-btn sf-btn-primary sf-chrome-control" onClick={() => rt.click("player:next")}>
              {LABELS.next} ›
            </button>
          )}
          {nav?.submit && (
            <button type="button" className="sf-btn sf-btn-primary sf-chrome-control" onClick={() => rt.click("player:submit")}>
              {LABELS.submit}
            </button>
          )}
        </footer>
      )}
      {shortcuts && (
        <div className="sf-modal-back" onClick={() => setShortcuts(false)}>
          <div className="sf-modal" role="dialog" aria-modal="true" aria-labelledby="sf-keys-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="sf-keys-title">{LABELS.shortcutsTitle}</h2>
            <table className="sf-keys">
              <tbody>
                {SHORTCUTS.map(([k, d]) => (
                  <tr key={k}>
                    <th scope="row">{d}</th>
                    <td>
                      <kbd>{k}</kbd>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="sf-modal-actions">
              <button type="button" className="sf-btn sf-btn-primary" autoFocus onClick={() => setShortcuts(false)}>
                {LABELS.close}
              </button>
            </div>
          </div>
        </div>
      )}
      {children}
    </div>
  );
}

/** Auto-built menu: scenes as headings, slides beneath; Free / Restricted / Locked (spec §9). */
function Menu({ rt, onPick }: { rt: StoryRuntime; onPick: () => void }) {
  const cur = rt.currentSlide;
  const mode = rt.project.player.navigation;
  const multi = rt.index.scenes.length > 1;
  return (
    <ol className="sf-menu">
      {rt.index.scenes.map((scene) => (
        <li key={scene.id}>
          {multi && <div className="sf-menu-scene">{scene.name}</div>}
          <ol>
            {scene.slides.map((s) => {
              const current = cur?.slide.id === s.id;
              // SPEC-U: Restricted allows viewed slides; Locked allows none from the menu.
              const allowed = mode === "free" || (mode === "restricted" && rt.hasViewed(s.id));
              return (
                <li key={s.id}>
                  <button type="button" className="sf-menu-item sf-chrome-control" aria-current={current ? "page" : undefined} aria-disabled={!allowed || undefined} onClick={() => {
                      if (!allowed || current) return;
                      rt.goTo(s.id);
                      onPick();
                    }}
                  >
                    {s.title}
                  </button>
                </li>
              );
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="sf-toggle">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

const fmt = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const svg = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const MenuIcon = () => (
  <svg {...svg}>
    <path d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);
const GearIcon = () => (
  <svg {...svg}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);
const PlayIcon = () => (
  <svg {...svg}>
    <polygon points="6 4 20 12 6 20 6 4" fill="currentColor" />
  </svg>
);
const PauseIcon = () => (
  <svg {...svg}>
    <rect x="6" y="4" width="4" height="16" fill="currentColor" />
    <rect x="14" y="4" width="4" height="16" fill="currentColor" />
  </svg>
);
