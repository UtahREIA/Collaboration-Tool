import { initials } from "@/lib/initials";

type Props = {
  name?: string | null;
  email?: string | null;
  url?: string | null;
  size?: number;
  className?: string;
};

export default function Avatar({ name, email, url, size = 32, className = "" }: Props) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={name || email || "avatar"}
        width={size}
        height={size}
        className={`shrink-0 rounded-full object-cover ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-slate-300 font-medium text-slate-700 dark:bg-slate-600 dark:text-slate-100 ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.4)) }}
    >
      {initials(name, email)}
    </span>
  );
}
