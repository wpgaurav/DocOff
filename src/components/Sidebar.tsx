import { useEffect, useState } from "react";
import {
  FileText,
  Columns,
  FolderOpen,
  CheckSquare,
  Plus,
  Search,
  Tag,
  ChevronDown,
  ChevronRight,
  X,
  Settings,
  TerminalSquare,
} from "lucide-react";
import { useDocumentStore } from "../stores/documentStore";
import { View } from "../types";

interface NavItem {
  view: View;
  label: string;
  icon: React.ReactNode;
}

const navItems: NavItem[] = [
  { view: "editor", label: "All Documents", icon: <FileText size={18} /> },
  { view: "kanban", label: "Kanban Board", icon: <Columns size={18} /> },
  { view: "folders", label: "Folders", icon: <FolderOpen size={18} /> },
  { view: "tasks", label: "Tasks", icon: <CheckSquare size={18} /> },
];

export default function Sidebar() {
  const {
    currentView,
    setView,
    tags,
    folders,
    selectedTag,
    selectedFolder,
    setSelectedTag,
    setSelectedFolder,
    searchQuery,
    setSearchQuery,
    createDocument,
    createFolder,
    fetchTags,
    fetchFolders,
    showTerminal,
    toggleTerminal,
  } = useDocumentStore();

  const [tagsExpanded, setTagsExpanded] = useState(true);
  const [foldersExpanded, setFoldersExpanded] = useState(true);
  const [showNewDocInput, setShowNewDocInput] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState("");
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  useEffect(() => {
    fetchTags();
    fetchFolders();
  }, [fetchTags, fetchFolders]);

  const handleCreateDocument = () => {
    if (newDocTitle.trim()) {
      createDocument(newDocTitle.trim());
      setNewDocTitle("");
      setShowNewDocInput(false);
    }
  };

  const handleCreateFolder = async () => {
    if (newFolderName.trim()) {
      const name = await createFolder(newFolderName.trim());
      if (name) {
        setSelectedFolder(name);
        setView("folders");
      }
      setNewFolderName("");
      setShowNewFolderInput(false);
    }
  };

  return (
    <aside className="w-64 h-screen bg-sidebar flex flex-col border-r border-border select-none">
      {/* App title */}
      <div className="px-5 py-4 border-b border-sidebar-active">
        <h1 className="text-xl font-bold text-white tracking-tight">DocOff</h1>
        <p className="text-xs text-text-muted mt-0.5">Document Manager</p>
      </div>

      {/* Search */}
      <div className="px-3 py-3 border-b border-sidebar-active">
        <div className="relative">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted"
          />
          <input
            type="text"
            placeholder="Search documents..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-sidebar-active text-gray-300 text-sm rounded-md pl-8 pr-8 py-1.5 outline-none focus:ring-1 focus:ring-accent placeholder-text-muted"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-gray-300"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="px-2 py-2 border-b border-sidebar-active">
        {navItems.map((item) => (
          <button
            key={item.view}
            onClick={() => {
              setView(item.view);
              setSelectedTag(null);
              setSelectedFolder(null);
            }}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
              currentView === item.view && !selectedTag && !selectedFolder
                ? "bg-sidebar-active text-white"
                : "text-gray-400 hover:bg-sidebar-hover hover:text-gray-200"
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </nav>

      {/* Scrollable sections */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
        {/* Tags section */}
        <div>
          <button
            onClick={() => setTagsExpanded(!tagsExpanded)}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-text-muted uppercase tracking-wider hover:text-gray-300"
          >
            {tagsExpanded ? (
              <ChevronDown size={12} />
            ) : (
              <ChevronRight size={12} />
            )}
            <Tag size={12} />
            Tags
          </button>
          {tagsExpanded && (
            <div className="ml-2 space-y-0.5">
              {tags.length === 0 ? (
                <p className="px-3 py-1 text-xs text-text-muted">No tags yet</p>
              ) : (
                tags.map((tag) => (
                  <button
                    key={tag}
                    onClick={() => {
                      setSelectedTag(selectedTag === tag ? null : tag);
                      setSelectedFolder(null);
                      setView("editor");
                    }}
                    className={`w-full text-left px-3 py-1 rounded text-sm transition-colors ${
                      selectedTag === tag
                        ? "bg-accent/20 text-accent"
                        : "text-gray-400 hover:bg-sidebar-hover hover:text-gray-300"
                    }`}
                  >
                    # {tag}
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Folders section */}
        <div>
          <div className="flex items-center">
            <button
              onClick={() => setFoldersExpanded(!foldersExpanded)}
              className="flex-1 flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-text-muted uppercase tracking-wider hover:text-gray-300"
            >
              {foldersExpanded ? (
                <ChevronDown size={12} />
              ) : (
                <ChevronRight size={12} />
              )}
              <FolderOpen size={12} />
              Folders
            </button>
            <button
              onClick={() => setShowNewFolderInput(!showNewFolderInput)}
              className="px-2 py-1 text-text-muted hover:text-gray-300 transition-colors"
              title="New Folder"
            >
              <Plus size={12} />
            </button>
          </div>
          {showNewFolderInput && (
            <div className="ml-2 px-3 py-1">
              <input
                type="text"
                placeholder="Folder name..."
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreateFolder();
                  if (e.key === "Escape") {
                    setShowNewFolderInput(false);
                    setNewFolderName("");
                  }
                }}
                autoFocus
                className="w-full bg-sidebar-active text-gray-200 text-xs rounded px-2 py-1 outline-none focus:ring-1 focus:ring-accent placeholder-text-muted"
              />
            </div>
          )}
          {foldersExpanded && (
            <div className="ml-2 space-y-0.5">
              {folders.length === 0 ? (
                <p className="px-3 py-1 text-xs text-text-muted">
                  No folders yet
                </p>
              ) : (
                folders.map((folder) => (
                  <button
                    key={folder}
                    onClick={() => {
                      setSelectedFolder(
                        selectedFolder === folder ? null : folder
                      );
                      setSelectedTag(null);
                      setView("folders");
                    }}
                    className={`w-full text-left px-3 py-1 rounded text-sm transition-colors ${
                      selectedFolder === folder
                        ? "bg-accent/20 text-accent"
                        : "text-gray-400 hover:bg-sidebar-hover hover:text-gray-300"
                    }`}
                  >
                    {folder}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom actions */}
      <div className="px-2 py-2 border-t border-sidebar-active space-y-1">
        {/* Terminal toggle */}
        <button
          onClick={toggleTerminal}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
            showTerminal
              ? "bg-sidebar-active text-white"
              : "text-gray-400 hover:bg-sidebar-hover hover:text-gray-200"
          }`}
        >
          <TerminalSquare size={18} />
          Terminal
        </button>

        {/* Settings */}
        <button
          onClick={() => {
            setView("settings");
            setSelectedTag(null);
            setSelectedFolder(null);
          }}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
            currentView === "settings"
              ? "bg-sidebar-active text-white"
              : "text-gray-400 hover:bg-sidebar-hover hover:text-gray-200"
          }`}
        >
          <Settings size={18} />
          Settings
        </button>
      </div>

      {/* New Document button */}
      <div className="px-3 py-3 border-t border-sidebar-active">
        {showNewDocInput ? (
          <div className="space-y-2">
            <input
              type="text"
              placeholder="Document title..."
              value={newDocTitle}
              onChange={(e) => setNewDocTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreateDocument();
                if (e.key === "Escape") {
                  setShowNewDocInput(false);
                  setNewDocTitle("");
                }
              }}
              autoFocus
              className="w-full bg-sidebar-active text-gray-200 text-sm rounded-md px-3 py-1.5 outline-none focus:ring-1 focus:ring-accent placeholder-text-muted"
            />
            <div className="flex gap-2">
              <button
                onClick={handleCreateDocument}
                className="flex-1 bg-accent hover:bg-accent-hover text-white text-sm py-1 rounded-md transition-colors"
              >
                Create
              </button>
              <button
                onClick={() => {
                  setShowNewDocInput(false);
                  setNewDocTitle("");
                }}
                className="flex-1 bg-sidebar-active hover:bg-sidebar-hover text-gray-300 text-sm py-1 rounded-md transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setShowNewDocInput(true)}
            className="w-full flex items-center justify-center gap-2 bg-accent hover:bg-accent-hover text-white text-sm font-medium py-2 rounded-md transition-colors"
          >
            <Plus size={16} />
            New Document
          </button>
        )}
      </div>
    </aside>
  );
}
