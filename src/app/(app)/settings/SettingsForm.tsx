"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Cropper from "react-easy-crop";
import PasswordField from "@/components/PasswordField";
import { getCroppedBlob, type PixelCrop } from "@/lib/cropImage";
import { updateMyProfile, changePassword, uploadAvatar, type ActionResult } from "./actions";

function useRun() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  function run(fn: () => Promise<ActionResult>, okText: string) {
    setMsg(null);
    start(async () => {
      try {
        const r = await fn();
        if ("error" in r) setMsg({ kind: "error", text: r.error });
        else setMsg({ kind: "ok", text: okText });
      } catch {
        setMsg({ kind: "error", text: "Something went wrong. Please try again." });
      }
    });
  }
  return { pending, msg, run, clear: () => setMsg(null) };
}

function Msg({ msg }: { msg: { kind: "error" | "ok"; text: string } | null }) {
  if (!msg) return null;
  return <p role={msg.kind === "error" ? "alert" : "status"} className={`text-sm ${msg.kind === "error" ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}>{msg.text}</p>;
}

export function AvatarSection({ avatarUrl, name }: { avatarUrl: string | null; name: string }) {
  const { pending, msg, run, clear } = useRun();
  const router = useRouter();
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<PixelCrop | null>(null);

  function reset() {
    setImageSrc(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCroppedAreaPixels(null);
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    clear();
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      setCroppedAreaPixels(null);
      setImageSrc(typeof reader.result === "string" ? reader.result : null);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function upload() {
    if (!croppedAreaPixels || !imageSrc) return;
    const src = imageSrc;
    const area = croppedAreaPixels;
    run(async () => {
      const blob = await getCroppedBlob(src, area, 512);
      const file = new File([blob], "avatar.jpg", { type: "image/jpeg" });
      const fd = new FormData();
      fd.append("file", file);
      const r = await uploadAvatar(fd);
      if ("ok" in r) {
        reset();
        router.refresh();
      }
      return r;
    }, "Photo updated.");
  }

  return (
    <section className="card flex flex-col gap-3 p-4">
      <h2 className="font-medium">Headshot</h2>
      {imageSrc ? (
        <div className="flex flex-col gap-3">
          <div className="relative h-64 w-full overflow-hidden rounded-md bg-stone-900">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={1}
              cropShape="round"
              showGrid={false}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, areaPixels) => setCroppedAreaPixels(areaPixels)}
            />
          </div>
          <label className="flex items-center gap-3 text-sm">Zoom
            <input type="range" min={1} max={3} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" className="flex-1" />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={pending || !croppedAreaPixels} onClick={upload} className="btn-primary">Upload</button>
            <button type="button" disabled={pending} onClick={reset} className="btn-secondary">Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-4">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt="Your headshot" className="h-20 w-20 rounded-full border dark:border-stone-700 object-cover" />
          ) : (
            <div aria-label="No headshot" className="flex h-20 w-20 items-center justify-center rounded-full border dark:border-stone-700 bg-stone-100 dark:bg-stone-700 text-2xl text-stone-500 dark:text-stone-400">{initial}</div>
          )}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Headshot file" onChange={onFile} className="text-sm" />
        </div>
      )}
      <Msg msg={msg} />
    </section>
  );
}

export function ProfileSection({ defaults }: { defaults: { full_name: string; pronouns: string; job_title: string; about: string } }) {
  const [v, setV] = useState(defaults);
  const { pending, msg, run } = useRun();
  return (
    <section className="card flex flex-col gap-3 p-4">
      <h2 className="font-medium">Profile</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateMyProfile(v), "Profile saved.");
        }}
      >
        <label className="flex flex-col gap-1 text-sm">Name
          <input required value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} className="input" />
        </label>
        <label className="flex flex-col gap-1 text-sm">Pronouns
          <input value={v.pronouns} onChange={(e) => setV({ ...v, pronouns: e.target.value })} className="input" />
        </label>
        <label className="flex flex-col gap-1 text-sm">Job title
          <input value={v.job_title} onChange={(e) => setV({ ...v, job_title: e.target.value })} className="input" />
        </label>
        <label className="flex flex-col gap-1 text-sm">About
          <textarea rows={4} value={v.about} onChange={(e) => setV({ ...v, about: e.target.value })} className="input" />
        </label>
        <div>
          <button type="submit" disabled={pending} className="btn-primary">Save</button>
        </div>
        <Msg msg={msg} />
      </form>
    </section>
  );
}

export function PasswordSection() {
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const { pending, msg, run } = useRun();
  return (
    <section className="card flex flex-col gap-3 p-4">
      <h2 className="font-medium">Change password</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const r = await changePassword(current, pw, confirm);
            if ("ok" in r) { setCurrent(""); setPw(""); setConfirm(""); }
            return r;
          }, "Password changed.");
        }}
      >
        <PasswordField id="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" required autoComplete="current-password" />
        <PasswordField id="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" required minLength={8} autoComplete="new-password" />
        <PasswordField id="confirm-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm new password" required minLength={8} autoComplete="new-password" />
        <div>
          <button type="submit" disabled={pending} className="btn-primary">Change password</button>
        </div>
        <Msg msg={msg} />
      </form>
    </section>
  );
}
