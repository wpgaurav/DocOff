export type Status = "todo" | "in-progress" | "review" | "done";

export type View = "editor" | "kanban" | "folders" | "tasks" | "settings";

export interface Document {
  id: string;
  title: string;
  content: string;
  tags: string[];
  folder: string;
  status: Status;
  isTask: boolean;
  dueDate: string | null;
  created: string;
  modified: string;
  filePath: string;
}

export interface AppSettings {
  documentsDir: string;
  assetsDir: string;
  defaultFolder: string;
  theme: "system" | "light" | "dark";
}
