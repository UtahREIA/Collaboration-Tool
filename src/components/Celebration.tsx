"use client";

import { useEffect, useState } from "react";
import { CELEBRATE_EVENT, GOLDEN_BUZZER_AT, type CelebrateDetail } from "@/lib/celebrate";

// A full-screen, click-through overlay that plays a short celebration whenever a
// task is marked done. Mounted once in the app layout; triggered from anywhere
// via celebrate() (see @/lib/celebrate). Each trigger adds an independent
// "burst" that removes itself when its animation ends, so rapid completions
// stack gracefully. Honors prefers-reduced-motion with a calm centered badge
// instead of flying confetti.
//
// Two flavors:
//  - normal: a unicorn + rainbow flies across behind a thick shower of confetti.
//  - golden: once a person hits GOLDEN_BUZZER_AT completions in one day, it
//    becomes the America's Got Talent "golden buzzer" — a gold confetti deluge
//    with a pulsing GOLDEN BUZZER! banner.

type Burst = { id: number; reduced: boolean; golden: boolean };

const CONFETTI = ["🌈", "✨", "⭐", "🎉", "💫", "🦄", "🌟", "🎊", "💖", "🏳️‍🌈"];
const GOLD = ["⭐", "🌟", "✨", "🏆", "👑", "🥇", "💛", "🎉"];
const FLY_MS = 2600; // keep in sync with the ct-fly / ct-gold animations below
const GOLD_MS = 3600;
const CALM_MS = 1600;
const MAX_CONCURRENT = 6;

// Plenty of confetti — this is meant to feel over-the-top.
const NORMAL_PIECES = 100;
const GOLD_PIECES = 180;

export default function Celebration() {
  const [bursts, setBursts] = useState<Burst[]>([]);

  useEffect(() => {
    let nextId = 1;
    function onCelebrate(e: Event) {
      const reduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const detail = (e as CustomEvent<CelebrateDetail>).detail;
      const golden = Boolean(detail?.golden);
      const id = nextId++;
      setBursts((prev) => (prev.length >= MAX_CONCURRENT ? prev : [...prev, { id, reduced, golden }]));
      window.setTimeout(
        () => setBursts((prev) => prev.filter((b) => b.id !== id)),
        reduced ? CALM_MS : golden ? GOLD_MS : FLY_MS,
      );
    }
    window.addEventListener(CELEBRATE_EVENT, onCelebrate);
    return () => window.removeEventListener(CELEBRATE_EVENT, onCelebrate);
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[120] overflow-hidden">
      <style>{CELEBRATION_CSS}</style>
      {bursts.map((b) =>
        b.reduced ? (
          <CalmBurst key={b.id} golden={b.golden} />
        ) : b.golden ? (
          <GoldBurst key={b.id} />
        ) : (
          <FlyBurst key={b.id} />
        ),
      )}
    </div>
  );
}

function FlyBurst() {
  // Confetti pieces scatter with per-piece randomness, computed once on mount.
  const [pieces] = useState(() =>
    Array.from({ length: NORMAL_PIECES }, (_, i) => ({
      emoji: CONFETTI[i % CONFETTI.length],
      left: Math.round(Math.random() * 100),
      delay: Math.round(Math.random() * 700),
      duration: 1500 + Math.round(Math.random() * 1100),
      drift: Math.round((Math.random() - 0.5) * 50),
      size: 18 + Math.round(Math.random() * 20),
    })),
  );
  return (
    <>
      <div className="ct-fly">
        <div className="ct-tail" />
        <span className="ct-unicorn">🦄</span>
      </div>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="ct-confetti"
          style={{
            left: `${p.left}%`,
            fontSize: `${p.size}px`,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.duration}ms`,
            // @ts-expect-error custom property consumed by the keyframes
            "--drift": `${p.drift}vw`,
          }}
        >
          {p.emoji}
        </span>
      ))}
    </>
  );
}

function GoldBurst() {
  const [pieces] = useState(() =>
    Array.from({ length: GOLD_PIECES }, (_, i) => ({
      emoji: GOLD[i % GOLD.length],
      left: Math.round(Math.random() * 100),
      delay: Math.round(Math.random() * 1100),
      duration: 1800 + Math.round(Math.random() * 1400),
      drift: Math.round((Math.random() - 0.5) * 60),
      size: 20 + Math.round(Math.random() * 26),
    })),
  );
  return (
    <>
      <div className="ct-gold-flash" />
      {pieces.map((p, i) => (
        <span
          key={i}
          className="ct-gold-piece"
          style={{
            left: `${p.left}%`,
            fontSize: `${p.size}px`,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.duration}ms`,
            // @ts-expect-error custom property consumed by the keyframes
            "--drift": `${p.drift}vw`,
          }}
        >
          {p.emoji}
        </span>
      ))}
      <div className="ct-gold-badge">
        <span className="ct-gold-buzzer">🟡</span>
        <span className="ct-gold-title">GOLDEN BUZZER!</span>
        <span className="ct-gold-sub">{GOLDEN_BUZZER_AT} tasks done today 🌟</span>
      </div>
    </>
  );
}

function CalmBurst({ golden }: { golden: boolean }) {
  return (
    <div className={`ct-calm${golden ? " ct-calm-gold" : ""}`}>
      <span>{golden ? "🏆" : "🦄"}</span>
      <span className="ct-calm-text">
        {golden ? `Golden buzzer! ${GOLDEN_BUZZER_AT} done today` : "Task complete!"}
      </span>
    </div>
  );
}

const CELEBRATION_CSS = `
.ct-fly {
  position: absolute;
  top: 38%;
  left: 0;
  display: flex;
  align-items: center;
  will-change: transform;
  animation: ct-fly 2600ms cubic-bezier(0.45, 0, 0.55, 1) forwards;
}
@keyframes ct-fly {
  0%   { transform: translateX(-55vw) translateY(0); }
  50%  { transform: translateX(28vw) translateY(-6vh); }
  100% { transform: translateX(118vw) translateY(2vh); }
}
.ct-tail {
  width: 46vw;
  height: 54px;
  border-radius: 999px;
  background: linear-gradient(90deg, #ef4444, #f97316, #eab308, #22c55e, #3b82f6, #8b5cf6);
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 60%);
  mask-image: linear-gradient(90deg, transparent, #000 60%);
  opacity: 0.85;
  filter: saturate(1.1);
}
.ct-unicorn {
  font-size: 56px;
  line-height: 1;
  margin-left: -10px;
  animation: ct-bob 420ms ease-in-out infinite;
}
@keyframes ct-bob {
  0%, 100% { transform: translateY(-4px) rotate(-4deg); }
  50%      { transform: translateY(4px) rotate(4deg); }
}
.ct-confetti {
  position: absolute;
  top: -8vh;
  font-size: 24px;
  will-change: transform, opacity;
  animation-name: ct-fall;
  animation-timing-function: ease-in;
  animation-fill-mode: forwards;
}
@keyframes ct-fall {
  0%   { transform: translateY(0) translateX(0) rotate(0deg); opacity: 0; }
  10%  { opacity: 1; }
  100% { transform: translateY(112vh) translateX(var(--drift, 0)) rotate(540deg); opacity: 0; }
}

/* ---- Golden buzzer ---- */
.ct-gold-flash {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 50% 42%, rgba(250, 204, 21, 0.45), rgba(250, 204, 21, 0) 60%);
  animation: ct-gold-flash 3600ms ease-out forwards;
}
@keyframes ct-gold-flash {
  0%   { opacity: 0; }
  12%  { opacity: 1; }
  55%  { opacity: 0.6; }
  100% { opacity: 0; }
}
.ct-gold-piece {
  position: absolute;
  top: -10vh;
  font-size: 28px;
  will-change: transform, opacity;
  filter: drop-shadow(0 0 4px rgba(250, 204, 21, 0.6));
  animation-name: ct-fall;
  animation-timing-function: ease-in;
  animation-fill-mode: forwards;
}
.ct-gold-badge {
  position: absolute;
  top: 44%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
  animation: ct-gold-pop 3600ms cubic-bezier(0.2, 1.4, 0.4, 1) forwards;
}
.ct-gold-buzzer {
  font-size: 68px;
  line-height: 1;
  filter: drop-shadow(0 0 16px rgba(250, 204, 21, 0.9));
  animation: ct-gold-slam 620ms cubic-bezier(0.2, 1.6, 0.4, 1) 2;
}
.ct-gold-title {
  font-size: clamp(28px, 7vw, 56px);
  font-weight: 900;
  letter-spacing: 0.04em;
  color: #b45309;
  background: linear-gradient(180deg, #fde68a, #f59e0b);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  text-shadow: 0 2px 10px rgba(180, 83, 9, 0.25);
}
.ct-gold-sub {
  font-size: clamp(13px, 2.6vw, 18px);
  font-weight: 700;
  color: #92400e;
  background: rgba(255, 251, 235, 0.92);
  border: 1px solid rgba(245, 158, 11, 0.5);
  border-radius: 999px;
  padding: 4px 16px;
  box-shadow: 0 4px 16px rgba(180, 83, 9, 0.2);
}
.dark .ct-gold-title { color: #fcd34d; }
.dark .ct-gold-sub { color: #fde68a; background: rgba(41, 37, 36, 0.92); border-color: rgba(245, 158, 11, 0.5); }
@keyframes ct-gold-pop {
  0%   { opacity: 0; transform: translate(-50%, -50%) scale(0.6); }
  10%  { opacity: 1; transform: translate(-50%, -50%) scale(1.08); }
  22%  { transform: translate(-50%, -50%) scale(1); }
  82%  { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -54%) scale(1); }
}
@keyframes ct-gold-slam {
  0%   { transform: translateY(-16px) scale(1.25); }
  60%  { transform: translateY(0) scale(1); }
  100% { transform: translateY(0) scale(1); }
}

/* ---- Reduced motion ---- */
.ct-calm {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  font-size: 44px;
  animation: ct-calm 1600ms ease-out forwards;
}
.ct-calm-text {
  font-size: 15px;
  font-weight: 600;
  color: #92400e;
  background: rgba(255, 255, 255, 0.92);
  border-radius: 999px;
  padding: 4px 14px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.12);
}
.ct-calm-gold .ct-calm-text {
  color: #b45309;
  background: rgba(255, 251, 235, 0.95);
  border: 1px solid rgba(245, 158, 11, 0.5);
}
.dark .ct-calm-text { color: #fcd34d; background: rgba(28, 25, 23, 0.92); }
.dark .ct-calm-gold .ct-calm-text { color: #fde68a; }
@keyframes ct-calm {
  0%   { opacity: 0; transform: translate(-50%, -50%) scale(0.7); }
  20%  { opacity: 1; transform: translate(-50%, -50%) scale(1.05); }
  70%  { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -52%) scale(1); }
}
`;
