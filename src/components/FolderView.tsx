import { useState } from "react";
import { FolderOpen, FileText, ChevronRight, Plus } from "lucide-react";
import { useDocumentStore } from "../stores/documentStore";
import { Document } from "../types";

export default function FolderView() {
  const {
    documents,
    folders,
    selectedFolder,
    setSelectedFolder,
    setActiveDocument,
    setView,
    createFolder,
  } = useDocumentStore();

  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  const handleCreateFolder = async () => {
    if (newFolderName.trim()) {
      const name = await createFolder(newFolderName.trim());
      if (name) {
        setSelectedFolder(name);
      }
      setNewFolderName("");
      setShowNewFolder(false);
    }
  };

  const folderDocs = selectedFolder
    ? documents.filter((d) => d.folder === selectedFolder)
    : [];

  const openDocument = (id: string) => {
    setActiveDocument(id);
    setView("editor");
  };

  return (
    <div className="flex-1 bg-content overflow-y-auto">
      <div className="max-w-4xl mx-auto p-8">
        <h2 className="text-2xl font-bold text-text mb-6">Folders</h2>

        <div className="flex gap-6">
          {/* Folder list */}
          <div className="w-64 shrink-0">
            <div className="bg-content-secondary border border-border rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-border bg-surface flex items-center justify-between">
                <h3 className="text-sm font-semibold text-text">
                  All Folders
                </h3>
                <button
                  onClick={() => setShowNewFolder(!showNewFolder)}
                  className="text-text-muted hover:text-accent transition-colors"
                  title="New Folder"
                >
                  <Plus size={16} />
                </button>
              </div>
              {showNewFolder && (
                <div className="px-4 py-2 border-b border-border">
                  <input
                    type="text"
                    placeholder="Folder name..."
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCreateFolder();
                      if (e.key === "Escape") {
                        setShowNewFolder(false);
                        setNewFolderName("");
                      }
                    }}
                    autoFocus
                    className="w-full text-sm border border-border rounded px-2 py-1.5 bg-input-bg text-text outline-none focus:ring-1 focus:ring-accent placeholder-text-muted"
                  />
                </div>
              )}
              {folders.length === 0 ? (
                <div className="p-6 text-center">
                  <FolderOpen size={32} className="mx-auto text-text-faint mb-2" />
                  <p className="text-sm text-text-secondary">No folders yet</p>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {folders.map((folder) => {
                    const count = documents.filter(
                      (d) => d.folder === folder
                    ).length;
                    return (
                      <button
                        key={folder}
                        onClick={() =>
                          setSelectedFolder(
                            selectedFolder === folder ? null : folder
                          )
                        }
                        className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                          selectedFolder === folder
                            ? "bg-accent/5 text-accent"
                            : "hover:bg-hover-bg text-text"
                        }`}
                      >
                        <FolderOpen
                          size={18}
                          className={
                            selectedFolder === folder
                              ? "text-accent"
                              : "text-text-muted"
                          }
                        />
                        <span className="flex-1 text-sm font-medium truncate">
                          {folder}
                        </span>
                        <span className="text-xs text-text-muted">{count}</span>
                        <ChevronRight
                          size={14}
                          className={`text-text-faint transition-transform ${
                            selectedFolder === folder ? "rotate-90" : ""
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Documents in selected folder */}
          <div className="flex-1">
            {selectedFolder ? (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <FolderOpen size={20} className="text-accent" />
                  <h3 className="text-lg font-semibold text-text">
                    {selectedFolder}
                  </h3>
                  <span className="text-sm text-text-muted ml-2">
                    {folderDocs.length} document
                    {folderDocs.length !== 1 ? "s" : ""}
                  </span>
                </div>

                {folderDocs.length === 0 ? (
                  <div className="text-center py-12 bg-content-secondary rounded-lg border border-border">
                    <FileText
                      size={32}
                      className="mx-auto text-text-faint mb-2"
                    />
                    <p className="text-text-secondary">
                      No documents in this folder
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {folderDocs.map((doc) => (
                      <FolderDocItem
                        key={doc.id}
                        document={doc}
                        onOpen={() => openDocument(doc.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-center h-64 bg-content-secondary rounded-lg border border-border">
                <div className="text-center">
                  <FolderOpen
                    size={48}
                    className="mx-auto text-text-faint mb-3"
                  />
                  <p className="text-text-secondary">
                    Select a folder to view its documents
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function FolderDocItem({
  document: doc,
  onOpen,
}: {
  document: Document;
  onOpen: () => void;
}) {
  const statusColors: Record<string, string> = {
    todo: "bg-todo",
    "in-progress": "bg-in-progress",
    review: "bg-review",
    done: "bg-done",
  };

  return (
    <button
      onClick={onOpen}
      className="w-full text-left p-4 bg-surface border border-border rounded-lg hover:border-accent/50 hover:shadow-sm transition-all group"
    >
      <div className="flex items-center gap-3">
        <FileText
          size={18}
          className="text-text-muted group-hover:text-accent transition-colors shrink-0"
        />
        <div className="flex-1 min-w-0">
          <h4 className="font-medium text-text group-hover:text-accent transition-colors truncate">
            {doc.title}
          </h4>
          <p className="text-xs text-text-secondary mt-0.5 truncate">
            {doc.content.slice(0, 100) || "Empty document"}
          </p>
        </div>
        <span
          className={`${statusColors[doc.status] || "bg-gray-400"} text-white text-xs px-2 py-0.5 rounded-full shrink-0`}
        >
          {doc.status}
        </span>
      </div>
      {doc.tags.length > 0 && (
        <div className="flex gap-1 mt-2 ml-8">
          {doc.tags.map((tag) => (
            <span
              key={tag}
              className="text-xs bg-tag text-tag-text px-1.5 py-0.5 rounded"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </button>
  );
}
