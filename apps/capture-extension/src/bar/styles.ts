/** The capture bar's styles (inside its closed shadow root, so the page's CSS never reaches it, nor it the page). */
export const BAR_CSS = `
:host { all: initial; position: fixed; z-index: 2147483647; left: 0; right: 0; bottom: 16px; display: flex; justify-content: center; pointer-events: none; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; color: #fff; }
/* No transform on the host: the dialogs' fixed scrim must cover the viewport, not the bar. */
.wrap { position: relative; pointer-events: auto; }
:host(.hidden) { visibility: hidden !important; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
button { all: unset; cursor: pointer; border-radius: 8px; font-weight: 600; white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; }
button:focus-visible, select:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid #6cc8bb; outline-offset: 2px; }
button:disabled { opacity: .45; cursor: default; }
svg { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

/* The bar */
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; max-width: calc(100vw - 24px); padding: 6px; cursor: grab; border-radius: 14px; background: #0b3b39; box-shadow: 0 14px 40px -12px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.08); }
/* Moved by dragging (move.ts). Notices and panels open where there is room. */
.grip { padding: 7px 2px; margin-right: -2px; color: #9fc4bf; cursor: grab; touch-action: none; } .grip:hover { color: #fff; }
.wrap.dragging, .wrap.dragging * { cursor: grabbing !important; user-select: none; }
.wrap.below .notes { bottom: auto; top: calc(100% + 6px); }
.wrap.below .panel { bottom: auto; top: calc(100% + 8px); }
.brand { display: flex; align-items: center; gap: 8px; font-weight: 700; white-space: nowrap; margin-right: 2px; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #ff7a59; box-shadow: 0 0 0 3px rgba(255,122,89,.3); }
.dot.paused { background: #f2c14e; box-shadow: 0 0 0 3px rgba(242,193,78,.3); }
.dot.blocked { background: #9aa5a3; box-shadow: none; }
.sep { width: 1px; align-self: stretch; margin: 4px 2px; background: rgba(255,255,255,.14); }
.tb { padding: 7px 9px; color: #e6f3f1; } .tb:hover { background: rgba(255,255,255,.1); }
.tb[aria-expanded="true"], .tb[aria-pressed="true"] { background: rgba(255,255,255,.16); }
select.mode { all: unset; cursor: pointer; padding: 7px 26px 7px 9px; border-radius: 8px; color: #e6f3f1; font-weight: 600; background: rgba(255,255,255,.06) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%23cfe7e3' fill='none' stroke-width='1.6'/%3E%3C/svg%3E") no-repeat right 9px center; }
select.mode option, select.mode optgroup { color: #16181d; background: #fff; }
.snap { padding: 7px 12px; background: #1a7a72; color: #fff; } .snap:hover { background: #22918a; }
.count { font-variant-numeric: tabular-nums; }
.recap { padding: 5px 9px; border-radius: 999px; background: #134f4b; color: #e6f3f1; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
.done { padding: 7px 12px; background: #fff; color: #0b3b39; } .done:hover { background: #f0f5f4; }
.more { padding: 7px; }

/* Notices: one tray joined to the bar, as wide as it. Newest last; at most three, the shortcut hint below them. */
.notes { position: absolute; left: 0; right: 0; bottom: calc(100% + 6px); display: flex; flex-direction: column; border-radius: 12px; overflow: hidden; background: #fff; color: #16181d; box-shadow: 0 14px 36px -12px rgba(0,0,0,.45), 0 0 0 1px #d8e5e2; pointer-events: auto; }
.notes:empty { display: none; }
.note { display: flex; align-items: flex-start; gap: 10px; padding: 10px 10px 10px 12px; border-left: 3px solid #1a7a72; font-size: 13px; line-height: 1.4; }
.note + .note { border-top: 1px solid #e3ecea; }
.note.k-err { border-left-color: #b3261e; } .note.k-err .title { color: #b3261e; }
.note.k-note { border-left-color: #e0a526; }
.note.k-hint { border-left-color: transparent; background: #f4f8f7; color: #4a5160; font-size: 12px; padding-top: 6px; padding-bottom: 6px; }
.note .body { flex: 1; min-width: 0; padding-top: 1px; } .note .title { font-weight: 700; display: block; color: #0b3b39; }
.note .acts { display: flex; align-items: center; gap: 6px; flex: none; }
.note .act { padding: 5px 10px; font-size: 12.5px; background: #e7f2f0; color: #0b3b39; } .note .act:hover { background: #d6ebe7; }
.note .act.primary { background: #1a7a72; color: #fff; } .note .act.primary:hover { background: #22918a; }
.note .close { padding: 4px; color: #5c616b; } .note .close:hover { background: #eef4f3; color: #16181d; }
.note .close svg { width: 14px; height: 14px; }

/* Panels (captures, screen size) above the bar, right-aligned */
.panel { position: absolute; right: 0; bottom: calc(100% + 8px); width: 380px; max-width: calc(100vw - 24px); max-height: min(70vh, 640px, var(--room, 100vh)); overflow: auto; border-radius: 14px; background: #fff; color: #16181d; box-shadow: 0 18px 50px -14px rgba(0,0,0,.5), 0 0 0 1px #d8e5e2; }
.panel header { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 14px; background: #fff; border-bottom: 1px solid #e3ecea; font-weight: 700; }
.panel header .grow { flex: 1; }
.panel .muted { color: #5c616b; font-weight: 400; }
.ib { padding: 5px; color: #3d4450; } .ib:hover { background: #eef4f3; }
.panel.menu { width: 250px; padding: 6px; }
.mi { box-sizing: border-box; display: flex; gap: 10px; width: 100%; padding: 8px 10px; font-weight: 500; } .mi:hover, .mi:focus-visible { background: #eef4f3; }
.mi svg { color: #5c616b; } .mi .hint { margin-left: auto; color: #5c616b; font-weight: 400; font-size: 12px; font-variant-numeric: tabular-nums; }
.mi:focus-visible { outline-offset: -2px; }
.mi.danger, .mi.danger svg { color: #b3261e; } .mi.danger:hover, .mi.danger:focus-visible { background: #fbeceb; }
.panel [role=separator] { height: 1px; margin: 6px 0; background: #e3ecea; }
.group { padding: 10px 12px 4px; }
.items { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.panel.list:has(.cap) { width: 460px; }
.panel.detail-panel { width: min(1080px, calc(100vw - 24px)); max-height: 86vh; right: auto; left: 50%; transform: translateX(-50%); }
.wrap.moved .panel.detail-panel { position: fixed; inset: 0; margin: auto; height: fit-content; transform: none; }
.cap { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px; }
.item { display: grid; grid-template-columns: 160px minmax(0, 1fr); box-sizing: border-box; gap: 10px; width: 100%; padding: 6px; border-radius: 10px; color: inherit; font-weight: 400; white-space: normal; }
.item:hover { background: #f1f6f5; }
.item.tab { grid-template-columns: minmax(0, 1fr); padding: 8px 10px; box-sizing: border-box; } .items > li { min-width: 0; }
.item.tab:disabled { opacity: 1; cursor: default; background: none; } .item.tab:disabled .t { color: #5c616b; font-weight: 400; }
.thumb { display: block; width: 160px; height: 100px; border-radius: 6px; background: #e7eeed; object-fit: cover; object-position: top left; box-shadow: inset 0 0 0 1px #d8e5e2; }
.ph { display: grid; place-items: center; color: #5c616b; font-size: 11px; font-weight: 700; }
.meta { min-width: 0; display: grid; align-content: start; gap: 2px; }
.meta .t { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta .s { color: #5c616b; font-size: 12px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.empty { margin: 0 0 8px; color: #5c616b; font-size: 12.5px; }
.detail { padding: 12px 14px 14px; display: grid; gap: 12px; }
.detail .big { width: 100%; height: auto; max-height: calc(86vh - 150px); object-fit: contain; object-position: center; background: none; box-shadow: none; border-radius: 8px; } .detail .big.ph { aspect-ratio: 16 / 10; background: #e7eeed; }
.btn.open { display: inline-flex; align-items: center; gap: 6px; }
fieldset { border: 0; margin: 0; padding: 0; display: grid; gap: 6px; }
.facts { margin: 0; color: #5c616b; font-size: 12.5px; }
legend, .lbl { font-weight: 700; font-size: 12px; color: #3d4450; padding: 0; margin-bottom: 2px; }
textarea, input[type=text], input[type=number] { font: inherit; color: #16181d; background: #fff; border: 1px solid #c9d8d5; border-radius: 8px; padding: 7px 9px; width: 100%; }
.row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.row.end { justify-content: flex-end; }
.btn { padding: 7px 12px; background: #eef4f3; color: #0b3b39; } .btn:hover { background: #e1ecea; }
.btn.primary { background: #1a7a72; color: #fff; } .btn.primary:hover { background: #22918a; }
.btn.danger { background: transparent; color: #b3261e; } .btn.danger:hover { background: #fbeceb; }
.spacer { flex: 1; }
.vp { padding: 12px 14px 14px; display: grid; gap: 10px; }
.vp .dims { display: grid; grid-template-columns: 1fr auto 1fr auto; align-items: end; gap: 8px; }
.vp .dims label { display: grid; gap: 3px; font-weight: 700; font-size: 12px; color: #3d4450; }
.vp .times { padding-bottom: 8px; color: #5c616b; }
.vp .ratio { padding-bottom: 8px; color: #5c616b; font-variant-numeric: tabular-nums; min-width: 42px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { padding: 4px 9px; border-radius: 999px; background: #eef4f3; color: #0b3b39; font-size: 12.5px; }
.chip:hover { background: #e1ecea; } .chip[aria-pressed="true"] { background: #1a7a72; color: #fff; }

/* Dialogs */
.scrim { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(10,20,20,.45); pointer-events: auto; }
.dialog { width: 420px; max-width: calc(100vw - 32px); max-height: calc(100vh - 48px); overflow: auto; padding: 20px; border-radius: 16px; background: #fff; color: #16181d; box-shadow: 0 24px 60px -16px rgba(0,0,0,.55); display: grid; gap: 12px; }
.dialog h2 { margin: 0; font-size: 17px; }
.dialog p { margin: 0; color: #3d4450; }

.flash { position: fixed; inset: 0; pointer-events: none; background: #fff; opacity: 0; transition: opacity .35s; }
.flash.on { opacity: .35; transition: none; }
@media (prefers-reduced-motion: reduce) { .flash { transition: none; } }
`;