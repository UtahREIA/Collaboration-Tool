export type NotifType = "assigned" | "mentioned" | "due_soon" | string;

/** A short message. The actor's name is rendered separately (bold) by the UI. */
export function describeNotification(type: NotifType, body: string | null): string {
  const b = body ? `: ${body}` : "";
  switch (type) {
    case "assigned":
      return `assigned you a task${b}`;
    case "mentioned":
      return `mentioned you${b}`;
    case "due_soon":
      return `reminder — task due soon${b}`;
    default:
      return `sent you a notification${b}`;
  }
}
