"use client";

import { useEffect, useState } from "react";
import { CELEBRATE_EVENT } from "@/lib/celebrate";

// A full-screen, click-through overlay that plays a short unicorn-and-rainbow
// celebration whenever a task is marked done. Mounted once in the app layout;
// triggered from anywhere via celebrate() (see @/lib/celebrate). Each trigger
// adds an independent "burst" that removes itself when its animation ends, so
// rapid completions stack gracefully. Honors prefers-reduced-motion with a
// calm centered badge instead of flying confetti.

type Burst = { id: number; reduced: boolean };

const CONFETTI = ["🌈", "✨", "⭐", "🎉", "💫", "🦄", "🌟"];
const FLY_MS = 2400; // keep in sync with the ct-fly animation below
const CALM_MS = 1400;
const MAX_CONCURRENT = 5;

export default function Celebration() {
  const [bursts, setBursts] = useState<Burst[]>([]);

  useEffect(() => {
    let nextId = 1;
    function onCelebrate() {
      const reduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const id = nextId++;
      setBursts((prev) => (prev.length >= MAX_CONCURRENT ? prev : [...prev, { id, reduced }]));
      window.setTimeout(
        () => setBursts((prev) => prev.filter((b) => b.id !== id)),
        reduced ? CALM_MS : FLY_MS,
      );
    }
    window.addEventListener(CELEBRATE_EVENT, onCelebrate);
    return () => window.removeEventListener(CELEBRATE_EVENT, onCelebrate);
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[120] overflow-hidden">
      <style>{CELEBRATION_CSS}</style>
      {bursts.map((b) => (b.reduced ? <CalmBurst key={b.id} /> : <FlyBurst key={b.id} />))}
    </div>
  );
}

function FlyBurst() {
  // Confetti pieces scatter with per-piece randomness, computed once on mount.
  const [pieces] = useState(() =>
    Array.from({ length: 16 }, (_, i) => ({
      emoji: CONFETTI[i % CONFETTI.length],
      left: Math.round(Math.random() * 100),
      delay: Math.round(Math.random() * 500),
      duration: 1500 + Math.round(Math.random() * 900),
      drift: Math.round((Math.random() - 0.5) * 40),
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

function CalmBurst() {
  return (
    <div className="ct-calm">
      <span>🦄</span>
      <span className="ct-calm-text">Task complete!</span>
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
  animation: ct-fly 2400ms cubic-bezier(0.45, 0, 0.55, 1) forwards;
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
  animation: ct-calm 1400ms ease-out forwards;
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
.dark .ct-calm-text { color: #fcd34d; background: rgba(28, 25, 23, 0.92); }
@keyframes ct-calm {
  0%   { opacity: 0; transform: translate(-50%, -50%) scale(0.7); }
  20%  { opacity: 1; transform: translate(-50%, -50%) scale(1.05); }
  70%  { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -52%) scale(1); }
}
`;
