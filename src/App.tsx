import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import "./styles.css";
import Sidebar from "./components/Sidebar";
import Editor from "./components/Editor";
import KanbanBoard from "./components/KanbanBoard";
import FolderView from "./components/FolderView";
import TaskList from "./components/TaskList";
import Settings from "./components/Settings";
import TerminalPanel from "./components/Terminal";
import { useDocumentStore } from "./stores/documentStore";

function App() {
  const {
    currentView,
    fetchDocuments,
    fetchTags,
    fetchFolders,
    fetchSettings,
    createDocument,
    importFile,
    selectedFolder,
    settings,
  } = useDocumentStore();

  const [isDragOver, setIsDragOver] = useState(false);

  // Init
  useEffect(() => {
    fetchDocuments();
    fetchTags();
    fetchFolders();
    fetchSettings();
  }, [fetchDocuments, fetchTags, fetchFolders, fetchSettings]);

  // Theme management
  useEffect(() => {
    if (!settings) return;

    const applyTheme = (theme: string) => {
      if (theme === "dark") {
        document.documentElement.setAttribute("data-theme", "dark");
      } else if (theme === "light") {
        document.documentElement.setAttribute("data-theme", "light");
      } else {
        // System: detect and follow OS preference
        const isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
        document.documentElement.setAttribute(
          "data-theme",
          isDark ? "dark" : "light"
        );
      }
    };

    applyTheme(settings.theme);

    // Listen for system theme changes when in "system" mode
    if (settings.theme === "system") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = (e: MediaQueryListEvent) => {
        document.documentElement.setAttribute(
          "data-theme",
          e.matches ? "dark" : "light"
        );
      };
      mediaQuery.addEventListener("change", handler);
      return () => mediaQuery.removeEventListener("change", handler);
    }
  }, [settings]);

  // Menu bar "New Document"
  useEffect(() => {
    const unlisten = listen("menu-new-document", () => {
      createDocument("Untitled Document");
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [createDocument]);

  // File watcher: refresh when files are added via Finder
  useEffect(() => {
    const unlisten = listen("documents-changed", () => {
      fetchDocuments();
      fetchTags();
      fetchFolders();
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [fetchDocuments, fetchTags, fetchFolders]);

  // Prevent browser default drag behavior (would navigate to the file)
  useEffect(() => {
    const prevent = (e: DragEvent) => e.preventDefault();
    document.addEventListener("dragover", prevent);
    document.addEventListener("drop", prevent);
    return () => {
      document.removeEventListener("dragover", prevent);
      document.removeEventListener("drop", prevent);
    };
  }, []);

  // Drag & drop file import — events are on the webview, not the window
  useEffect(() => {
    const webview = getCurrentWebview();
    const unlisten = webview.onDragDropEvent((event) => {
      if (event.payload.type === "enter" || event.payload.type === "over") {
        setIsDragOver(true);
      } else if (event.payload.type === "leave") {
        setIsDragOver(false);
      } else if (event.payload.type === "drop") {
        setIsDragOver(false);
        const paths = event.payload.paths;
        const targetFolder = selectedFolder || "Uncategorized";
        for (const path of paths) {
          importFile(path, targetFolder);
        }
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [importFile, selectedFolder]);

  const renderView = () => {
    switch (currentView) {
      case "editor":
        return <Editor />;
      case "kanban":
        return <KanbanBoard />;
      case "folders":
        return <FolderView />;
      case "tasks":
        return <TaskList />;
      case "settings":
        return <Settings />;
      default:
        return <Editor />;
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-content">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden relative">
        <div className="flex-1 flex overflow-hidden">
          {renderView()}
        </div>
        <TerminalPanel />

        {/* Drop zone overlay */}
        {isDragOver && (
          <div className="absolute inset-0 bg-accent/10 border-2 border-dashed border-accent rounded-lg z-50 flex items-center justify-center pointer-events-none">
            <div className="bg-surface border border-border rounded-xl p-8 shadow-lg text-center">
              <p className="text-lg font-semibold text-text">
                Drop files to import
              </p>
              <p className="text-sm text-text-secondary mt-1">
                .md, .docx, .doc, .txt files supported
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
