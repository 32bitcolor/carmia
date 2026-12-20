import type { ThemeTokens } from "@carmia/design";
import type { CSSProperties, ReactNode } from "react";

/*
 * Small drawings (120 × 72) of cover layouts, menu types, lesson headers and lesson buttons, in the
 * course's own colors: set the --t-* variables with thumbVars(theme) on a parent.
 */

/** The theme's colors as the variables the drawings read. */
export function thumbVars(t: ThemeTokens): CSSProperties {
  const p = t.palettes.primary;
  return {
    "--t-page": t.surfaces.page.bg,
    "--t-raised": t.surfaces.raised.bg,
    "--t-subtle": t.surfaces.subtle.bg,
    "--t-ink": t.surfaces.page.fgHeading,
    "--t-muted": t.surfaces.page.fgMuted,
    "--t-line": t.surfaces.page.border,
    "--t-brand": t.surfaces.brand.bg,
    "--t-brand-ink": t.surfaces.brand.fgHeading,
    "--t-fill": t.surfaces.page.fill,
    "--t-tint": t.surfaces["brand-tint"].bg,
    "--t-inverse": t.surfaces.inverse.bg,
    "--t-inverse-ink": t.surfaces.inverse.fgHeading,
    "--t-img-a": p[300],
    "--t-img-b": p[600],
  } as CSSProperties;
}

const Svg = ({ children, bg = "var(--t-page)" }: { children?: ReactNode; bg?: string }) => (
  <svg viewBox="0 0 120 72" className="block h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
    <rect width="120" height="72" fill={bg} />
    {children}
  </svg>
);
const Img = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} fill="var(--t-img-a)" />
    <path d={`M${x} ${y + h} L${x + w * 0.38} ${y + h * 0.45} L${x + w * 0.6} ${y + h * 0.7} L${x + w * 0.78} ${y + h * 0.52} L${x + w} ${y + h * 0.82} V${y + h} Z`} fill="var(--t-img-b)" opacity="0.75" />
    <circle cx={x + w * 0.74} cy={y + h * 0.26} r={Math.min(w, h) * 0.08} fill="var(--t-page)" opacity="0.8" />
  </g>
);
const Bar = ({ x, y, w, h = 3.5, fill = "var(--t-muted)", o = 0.55 }: { x: number; y: number; w: number; h?: number; fill?: string; o?: number }) => <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} opacity={o} />;
const Title = ({ x, y, w, fill = "var(--t-ink)" }: { x: number; y: number; w: number; fill?: string }) => <rect x={x} y={y} width={w} height={6} rx={2} fill={fill} />;
const Btn = ({ x, y, w = 22 }: { x: number; y: number; w?: number }) => <rect x={x} y={y} width={w} height={7} rx={3.5} fill="var(--t-fill)" />;

/** A cover layout (and which side its image is on). */
export function coverThumb(layout: string, side: "left" | "right" = "left"): ReactNode {
  const flip = side === "right";
  switch (layout) {
    case "split":
    case "two-thirds": {
      const iw = layout === "split" ? 60 : 80;
      const ix = flip ? 120 - iw : 0;
      const tx = flip ? 8 : iw + 8;
      const tw = 120 - iw - 16;
      return (
        <Svg>
          <Img x={ix} y={0} w={iw} h={72} />
          <Title x={tx} y={22} w={tw * 0.9} />
          <Bar x={tx} y={33} w={tw * 0.75} />
          <Bar x={tx} y={39} w={tw * 0.55} />
          <Btn x={tx} y={49} w={Math.min(22, tw)} />
        </Svg>
      );
    }
    case "full-bleed":
      return (
        <Svg>
          <Img x={0} y={0} w={120} h={72} />
          <rect width="120" height="72" fill="#000" opacity="0.35" />
          <Title x={12} y={26} w={56} fill="#fff" />
          <Bar x={12} y={37} w={40} fill="#fff" o={0.85} />
          <Btn x={12} y={48} />
        </Svg>
      );
    case "card":
      return (
        <Svg>
          <Img x={0} y={0} w={120} h={72} />
          <rect x={28} y={12} width={64} height={48} rx={4} fill="var(--t-raised)" />
          <Title x={38} y={24} w={44} />
          <Bar x={42} y={35} w={36} />
          <Btn x={49} y={45} />
        </Svg>
      );
    case "minimal":
      return (
        <Svg bg="var(--t-brand)">
          <Title x={12} y={26} w={60} fill="var(--t-brand-ink)" />
          <Bar x={12} y={37} w={44} fill="var(--t-brand-ink)" o={0.75} />
        </Svg>
      );
    default:
      return <Svg />;
  }
}

/** A menu (navigation) type. */
export function navThumb(type: string): ReactNode {
  const content = (x: number, y = 14, w = 70) => (
    <>
      <Title x={x} y={y} w={w * 0.6} />
      <Bar x={x} y={y + 12} w={w} />
      <Bar x={x} y={y + 19} w={w * 0.9} />
      <Bar x={x} y={y + 26} w={w * 0.7} />
    </>
  );
  switch (type) {
    case "sidebar":
      return (
        <Svg>
          <rect width="36" height="72" fill="var(--t-subtle)" />
          <rect x="36" width="0.8" height="72" fill="var(--t-line)" />
          {[12, 22, 32, 42].map((y, i) => (
            <g key={y}>
              <circle cx="8" cy={y + 1.5} r="2.6" fill={i === 1 ? "var(--t-fill)" : "var(--t-line)"} />
              <Bar x={14} y={y} w={16} />
            </g>
          ))}
          {content(46, 14, 62)}
        </Svg>
      );
    case "compact":
      return (
        <Svg>
          {content(22, 10, 76)}
          <rect x="6" y="52" width="40" height="13" rx="6.5" fill="var(--t-raised)" stroke="var(--t-line)" />
          <circle cx="14" cy="58.5" r="3" fill="var(--t-fill)" />
          <Bar x={20} y={57} w={20} />
        </Svg>
      );
    case "topbar":
      return (
        <Svg>
          <rect width="120" height="12" fill="var(--t-raised)" />
          <rect y="12" width="120" height="0.8" fill="var(--t-line)" />
          <Bar x={8} y={4.3} w={20} />
          <Bar x={86} y={4.3} w={26} />
          {content(22, 22, 76)}
        </Svg>
      );
    case "overlay":
      return (
        <Svg bg="var(--t-inverse)">
          {[14, 26, 38, 50].map((y) => (
            <Bar key={y} x={34} y={y} w={52} h={4.5} fill="var(--t-inverse-ink)" o={0.8} />
          ))}
        </Svg>
      );
    default:
      return <Svg>{content(22, 16, 76)}</Svg>;
  }
}

/** A lesson header surface (with its real colors when it's a theme surface). */
export function headerThumb(surface: string, colors: { bg: string; fg: string } | null): ReactNode {
  return (
    <Svg>
      {surface === "image" ? (
        <>
          <Img x={0} y={0} w={120} h={36} />
          <rect width="120" height="36" fill="#000" opacity="0.4" />
        </>
      ) : (
        <rect width="120" height="36" fill={colors?.bg ?? "var(--t-subtle)"} />
      )}
      <rect x="0" y="35.5" width="120" height="0.6" fill="var(--t-line)" />
      <Bar x={20} y={10} w={22} h={3} fill={surface === "image" ? "#fff" : colors?.fg ?? "var(--t-ink)"} o={0.7} />
      <Title x={20} y={18} w={62} fill={surface === "image" ? "#fff" : colors?.fg ?? "var(--t-ink)"} />
      <Bar x={20} y={46} w={80} />
      <Bar x={20} y={53} w={72} />
      <Bar x={20} y={60} w={54} />
    </Svg>
  );
}

/** The previous / next lesson buttons: an "Up next" card or full-width bars. */
export function lessonButtonThumb(style: "card" | "bar"): ReactNode {
  return style === "card" ? (
    <Svg>
      <Bar x={14} y={10} w={92} />
      <Bar x={14} y={17} w={70} />
      <rect x="40" y="30" width="66" height="32" rx="4" fill="var(--t-raised)" stroke="var(--t-line)" />
      <Bar x={47} y={37} w={18} h={3} />
      <Title x={47} y={44} w={42} />
      <Btn x={47} y={53} w={18} />
    </Svg>
  ) : (
    <Svg>
      <Bar x={14} y={10} w={92} />
      <Bar x={14} y={17} w={70} />
      <rect x="0" y="34" width="59.5" height="22" fill="var(--t-subtle)" />
      <rect x="60.5" y="34" width="59.5" height="22" fill="var(--t-fill)" />
      <Bar x={8} y={43} w={30} />
      <Bar x={70} y={43} w={34} fill="var(--t-page)" o={0.9} />
    </Svg>
  );
}
