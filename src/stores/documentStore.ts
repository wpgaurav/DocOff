import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { AppSettings, Document, Status, View } from "../types";

interface CreateDocumentOptions {
  folder?: string;
  status?: Status;
  openAfter?: boolean;
}

interface DocumentState {
  documents: Document[];
  activeDocumentId: string | null;
  currentView: View;
  searchQuery: string;
  selectedTag: string | null;
  selectedFolder: string | null;
  tags: string[];
  folders: string[];
  settings: AppSettings | null;
  showTerminal: boolean;
  terminalCwd: string;

  fetchDocuments: () => Promise<void>;
  createDocument: (
    title: string,
    options?: CreateDocumentOptions
  ) => Promise<Document | undefined>;
  updateDocument: (doc: Document) => Promise<void>;
  deleteDocument: (id: string) => Promise<void>;
  importFile: (filePath: string, targetFolder: string) => Promise<Document | undefined>;
  createFolder: (name: string) => Promise<string | undefined>;
  setActiveDocument: (id: string | null) => void;
  setView: (view: View) => void;
  setSearchQuery: (query: string) => void;
  setSelectedTag: (tag: string | null) => void;
  setSelectedFolder: (folder: string | null) => void;
  searchDocuments: (query: string) => Promise<void>;
  fetchTags: () => Promise<void>;
  fetchFolders: () => Promise<void>;
  getActiveDocument: () => Document | undefined;
  fetchSettings: () => Promise<void>;
  updateSettings: (updates: Partial<AppSettings>) => Promise<void>;
  toggleTerminal: () => void;
  setTerminalCwd: (cwd: string) => void;
}

export const useDocumentStore = create<DocumentState>((set, get) => ({
  documents: [],
  activeDocumentId: null,
  currentView: "editor",
  searchQuery: "",
  selectedTag: null,
  selectedFolder: null,
  tags: [],
  folders: [],
  settings: null,
  showTerminal: false,
  terminalCwd: "",

  fetchDocuments: async () => {
    try {
      const documents = await invoke<Document[]>("list_documents");
      set({ documents });
    } catch (error) {
      console.error("Failed to fetch documents:", error);
    }
  },

  createDocument: async (title: string, options?: CreateDocumentOptions) => {
    const { folder = "Uncategorized", status = "todo", openAfter = true } =
      options ?? {};
    try {
      const doc = await invoke<Document>("create_document", {
        title,
        folder,
        tags: [],
        status,
        isTask: false,
      });
      const updates: Partial<DocumentState> = {
        documents: [...get().documents, doc],
      };
      if (openAfter) {
        updates.activeDocumentId = doc.id;
        updates.currentView = "editor";
      }
      set(updates as DocumentState);
      get().fetchTags();
      get().fetchFolders();
      return doc;
    } catch (error) {
      console.error("Failed to create document:", error);
      return undefined;
    }
  },

  updateDocument: async (doc: Document) => {
    try {
      const updated = await invoke<Document>("update_document", {
        id: doc.id,
        title: doc.title,
        content: doc.content,
        tags: doc.tags,
        folder: doc.folder,
        status: doc.status,
        isTask: doc.isTask,
        dueDate: doc.dueDate ?? "",
      });
      if (updated) {
        set((state) => ({
          documents: state.documents.map((d) =>
            d.id === updated.id ? updated : d
          ),
        }));
        get().fetchTags();
        get().fetchFolders();
      }
    } catch (error) {
      console.error("Failed to update document:", error);
    }
  },

  deleteDocument: async (id: string) => {
    try {
      await invoke("delete_document", { id });
      set((state) => ({
        documents: state.documents.filter((d) => d.id !== id),
        activeDocumentId:
          state.activeDocumentId === id ? null : state.activeDocumentId,
      }));
      get().fetchTags();
      get().fetchFolders();
    } catch (error) {
      console.error("Failed to delete document:", error);
    }
  },

  importFile: async (filePath: string, targetFolder: string) => {
    try {
      const doc = await invoke<Document>("import_file", {
        filePath,
        targetFolder,
      });
      set((state) => ({
        documents: [...state.documents, doc],
      }));
      get().fetchTags();
      get().fetchFolders();
      return doc;
    } catch (error) {
      console.error("Failed to import file:", error);
      return undefined;
    }
  },

  createFolder: async (name: string) => {
    try {
      const folderName = await invoke<string>("create_folder", { name });
      get().fetchFolders();
      return folderName;
    } catch (error) {
      console.error("Failed to create folder:", error);
      return undefined;
    }
  },

  setActiveDocument: (id: string | null) => {
    set({ activeDocumentId: id });
  },

  setView: (view: View) => {
    set({ currentView: view });
  },

  setSearchQuery: (query: string) => {
    set({ searchQuery: query });
  },

  setSelectedTag: (tag: string | null) => {
    set({ selectedTag: tag });
  },

  setSelectedFolder: (folder: string | null) => {
    set({ selectedFolder: folder });
  },

  searchDocuments: async (query: string) => {
    set({ searchQuery: query });
  },

  fetchTags: async () => {
    try {
      const tags = await invoke<string[]>("list_tags");
      set({ tags });
    } catch (error) {
      console.error("Failed to fetch tags:", error);
      const tags = Array.from(
        new Set(get().documents.flatMap((d) => d.tags))
      ).sort();
      set({ tags });
    }
  },

  fetchFolders: async () => {
    try {
      const folders = await invoke<string[]>("list_folders");
      set({ folders });
    } catch (error) {
      console.error("Failed to fetch folders:", error);
      const folders = Array.from(
        new Set(get().documents.map((d) => d.folder))
      ).sort();
      set({ folders });
    }
  },

  getActiveDocument: () => {
    const state = get();
    return state.documents.find((d) => d.id === state.activeDocumentId);
  },

  fetchSettings: async () => {
    try {
      const settings = await invoke<AppSettings>("get_settings");
      set({ settings, terminalCwd: settings.documentsDir });
    } catch (error) {
      console.error("Failed to fetch settings:", error);
    }
  },

  updateSettings: async (updates: Partial<AppSettings>) => {
    try {
      const settings = await invoke<AppSettings>("update_settings", updates);
      set({ settings });
      // Re-fetch documents if directory changed
      if (updates.documentsDir) {
        get().fetchDocuments();
        get().fetchTags();
        get().fetchFolders();
      }
    } catch (error) {
      console.error("Failed to update settings:", error);
    }
  },

  toggleTerminal: () => {
    const state = get();
    if (!state.showTerminal && state.settings) {
      // Set cwd to selected folder path or documents dir
      const base = state.settings.documentsDir;
      const cwd = state.selectedFolder
        ? `${base}/${state.selectedFolder}`
        : base;
      set({ showTerminal: true, terminalCwd: cwd });
    } else {
      set({ showTerminal: !state.showTerminal });
    }
  },

  setTerminalCwd: (cwd: string) => {
    set({ terminalCwd: cwd });
  },
}));
