import "@courseforge/schema/labels/blocks";
import type { Narration } from "@courseforge/schema";
import { FileText, Gauge, Headphones, Pause, Play } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Rich, useT } from "./core.tsx";

const clock = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
/** Only one narration plays at a time: starting one pauses the last. */
let playingNow: HTMLAudioElement | null = null;

/**
 * Block narration (block.narration): a compact player above or below the
 * block's content, with playback speed and a transcript. Loaded only for
 * blocks that have narration.
 */
export default function NarrationPlayer({ narration, label }: { narration: Narration; label: string }) {
  const t = useT();
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [open, setOpen] = useState(false);
  const transcriptId = useId();
  const name = `${label} ${t("narration")}`;
  useEffect(() => () => {
    if (playingNow === audio.current) playingNow = null;
  }, []);
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play();
    else a.pause();
  };
  return (
    <div className="cf-narration" data-position={narration.position} data-playing={playing || undefined}>
      <audio
        ref={audio}
        src={narration.src}
        preload="metadata"
        onPlay={(e) => {
          if (playingNow && playingNow !== e.currentTarget) playingNow.pause();
          playingNow = e.currentTarget;
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
      />
      <div className="cf-narration__bar" data-surface="raised">
        <button className="cf-narration__play" onClick={toggle} aria-label={playing ? t("pause", { name }) : t("play", { name })}>
          {playing ? <Pause size="1em" fill="currentColor" /> : <Play size="1em" fill="currentColor" />}
        </button>
        <span className="cf-narration__label" aria-hidden>
          <Headphones size="1em" /> {t("listen")}
        </span>
        <input
          type="range"
          className="cf-narration__seek"
          min={0}
          max={dur || 0}
          step={0.1}
          value={time}
          style={{ "--cf-progress": `${dur ? (time / dur) * 100 : 0}%` } as CSSProperties}
          aria-label={t("seek", { name })}
          aria-valuetext={t("timeOf", { time: clock(time), total: clock(dur) })}
          onChange={(e) => audio.current && (audio.current.currentTime = Number(e.target.value))}
        />
        <span className="cf-narration__time" aria-hidden>
          {clock(time)} / {clock(dur)}
        </span>
        <button
          className="cf-narration__btn"
          aria-label={t("playbackSpeed", { n: speed })}
          onClick={() => {
            const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
            setSpeed(next);
            if (audio.current) audio.current.playbackRate = next;
          }}
        >
          <Gauge size="1em" aria-hidden /> {speed}×
        </button>
        {narration.transcript && (
          <button className="cf-narration__btn" aria-expanded={open} aria-controls={transcriptId} aria-label={open ? t("hideTranscript") : t("showTranscript")} title={open ? t("hideTranscript") : t("showTranscript")} onClick={() => setOpen((o) => !o)}>
            <FileText size="1em" aria-hidden />
          </button>
        )}
      </div>
      {narration.transcript && (
        <div id={transcriptId} className="cf-narration__transcript" data-surface="subtle" hidden={!open}>
          <Rich html={narration.transcript} className="cf-prose" />
        </div>
      )}
    </div>
  );
}
