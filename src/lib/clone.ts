// Options for cloning a task, shared by the client dialog and the server action.
// These live outside the "use server" actions module on purpose: a "use server"
// file may only export async functions, so a runtime constant like CLONE_DEFAULTS
// cannot be exported from there.

export type CloneOptions = {
  name: string;
  description: boolean;
  assignee: boolean;
  subtasks: boolean;
  attachments: boolean;
  tags: boolean;
  project: boolean;
  dueDate: boolean;
  dependencies: boolean;
  parent: boolean;
};

// Defaults match Asana's dialog: description, subtasks, attachments, tags,
// project and parent on; assignee, due date and dependencies off.
export const CLONE_DEFAULTS: Omit<CloneOptions, "name"> = {
  description: true,
  assignee: false,
  subtasks: true,
  attachments: true,
  tags: true,
  project: true,
  dueDate: false,
  dependencies: false,
  parent: true,
};
