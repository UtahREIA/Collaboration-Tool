"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Star, Pin } from "lucide-react";
import { toggleStar, togglePin } from "@/app/(app)/projects/actions";

type Props = {
  projectId: string;
  starred: boolean;
  pinned: boolean;
  isAdmin: boolean;
};

export default function ProjectStarPin({ projectId, starred, pinned, isAdmin }: Props) {
  const router = useRouter();
  const [star, setStar] = useState(starred);
  const [pin, setPin] = useState(pinned);
  const [pending, start] = useTransition();

  function doStar() {
    const next = !star;
    setStar(next); // optimistic
    start(async () => {
      const r = await toggleStar(projectId, next);
      if ("error" in r) setStar(!next);
      router.refresh();
    });
  }

  function doPin() {
    const next = !pin;
    setPin(next);
    start(async () => {
      const r = await togglePin(projectId, next);
      if ("error" in r) setPin(!next);
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-1.5">
      {isAdmin ? (
        <button
          type="button"
          onClick={doStar}
          disabled={pending}
          aria-pressed={star}
          aria-label={star ? "Unstar for the team" : "Star for the team"}
          title={star ? "Starred for the team — click to unstar" : "Star this project for the whole team"}
          className="btn-secondary !px-2 !py-1.5"
        >
          <Star size={16} className={star ? "fill-amber-500 text-amber-500" : ""} aria-hidden="true" />
        </button>
      ) : star ? (
        <span
          title="Starred for the team"
          aria-label="Starred for the team"
          className="inline-flex items-center px-1"
        >
          <Star size={16} className="fill-amber-500 text-amber-500" aria-hidden="true" />
        </span>
      ) : null}
      {isAdmin && (
        <button
          type="button"
          onClick={doPin}
          disabled={pending}
          aria-pressed={pin}
          aria-label={pin ? "Unpin for the team" : "Pin for the team"}
          title={pin ? "Pinned for the whole team" : "Pin for the whole team"}
          className="btn-secondary !px-2 !py-1.5"
        >
          <Pin size={16} className={pin ? "fill-amber-500 text-amber-500" : ""} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
