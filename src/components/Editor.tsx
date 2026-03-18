import { useState, useEffect, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { FileText, Eye, Edit3, Trash2 } from "lucide-react";
import { useDocumentStore } from "../stores/documentStore";
import { Document, Status } from "../types";

const STATUS_OPTIONS: { value: Status; label: string; color: string }[] = [
  { value: "todo", label: "Todo", color: "bg-todo" },
  { value: "in-progress", label: "In Progress", color: "bg-in-progress" },
  { value: "review", label: "Review", color: "bg-review" },
  { value: "done", label: "Done", color: "bg-done" },
];

export default function Editor() {
  const {
    documents,
    activeDocumentId,
    selectedTag,
    searchQuery,
    setActiveDocument,
    setView,
    updateDocument,
    deleteDocument,
  } = useDocumentStore();

  const activeDocument = documents.find((d) => d.id === activeDocumentId);

  // When no document is active, show a document list
  if (!activeDocumentId) {
    return (
      <DocumentList
        documents={documents}
        selectedTag={selectedTag}
        searchQuery={searchQuery}
        onSelect={(id) => setActiveDocument(id)}
        onSwitchView={() => setView("kanban")}
      />
    );
  }

  if (!activeDocument) {
    return (
      <div className="flex-1 flex items-center justify-center bg-content">
        <div className="text-center text-text-muted">
          <FileText size={48} className="mx-auto mb-4 opacity-50" />
          <p className="text-lg">Document not found</p>
          <button
            onClick={() => setActiveDocument(null)}
            className="mt-4 text-accent hover:text-accent-hover text-sm"
          >
            Go back to document list
          </button>
        </div>
      </div>
    );
  }

  return (
    <EditorPane
      document={activeDocument}
      onUpdate={updateDocument}
      onDelete={deleteDocument}
      onBack={() => setActiveDocument(null)}
    />
  );
}

function DocumentList({
  documents,
  selectedTag,
  searchQuery,
  onSelect,
  onSwitchView: _onSwitchView,
}: {
  documents: Document[];
  selectedTag: string | null;
  searchQuery: string;
  onSelect: (id: string) => void;
  onSwitchView: () => void;
}) {
  let filtered = documents;
  if (selectedTag) {
    filtered = filtered.filter((d) => d.tags.includes(selectedTag));
  }
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
    );
  }

  return (
    <div className="flex-1 bg-content overflow-y-auto">
      <div className="max-w-4xl mx-auto p-8">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-text">
            {selectedTag ? `Tagged: #${selectedTag}` : "All Documents"}
          </h2>
          <span className="text-sm text-text-secondary">
            {filtered.length} document{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="text-center py-16">
            <FileText size={48} className="mx-auto mb-4 text-text-faint" />
            <p className="text-text-secondary text-lg">No documents found</p>
            <p className="text-text-muted text-sm mt-2">
              Create a new document to get started
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((doc) => (
              <button
                key={doc.id}
                onClick={() => onSelect(doc.id)}
                className="w-full text-left p-4 bg-surface border border-border rounded-lg hover:border-accent/50 hover:shadow-sm transition-all group"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-text group-hover:text-accent transition-colors truncate">
                      {doc.title}
                    </h3>
                    <p className="text-sm text-text-secondary mt-1 line-clamp-2">
                      {doc.content.slice(0, 150) || "Empty document"}
                    </p>
                  </div>
                  <StatusBadge status={doc.status} />
                </div>
                <div className="flex items-center gap-2 mt-3">
                  {doc.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-xs bg-tag text-tag-text px-2 py-0.5 rounded-full"
                    >
                      {tag}
                    </span>
                  ))}
                  {doc.folder && (
                    <span className="text-xs text-text-muted ml-auto">
                      {doc.folder}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: Status }) {
  const config = STATUS_OPTIONS.find((s) => s.value === status);
  if (!config) return null;
  return (
    <span
      className={`${config.color} text-white text-xs px-2 py-0.5 rounded-full ml-2 shrink-0`}
    >
      {config.label}
    </span>
  );
}

function EditorPane({
  document: doc,
  onUpdate,
  onDelete,
  onBack,
}: {
  document: Document;
  onUpdate: (doc: Document) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onBack: () => void;
}) {
  const { folders } = useDocumentStore();
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.content);
  const [status, setStatus] = useState<Status>(doc.status);
  const [folder, setFolder] = useState(doc.folder);
  const [isTask, setIsTask] = useState(doc.isTask);
  const [tagsInput, setTagsInput] = useState(doc.tags.join(", "));
  const [activeTab, setActiveTab] = useState<"edit" | "preview">("edit");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync state when the document prop changes (different doc selected)
  useEffect(() => {
    setTitle(doc.title);
    setContent(doc.content);
    setStatus(doc.status);
    setFolder(doc.folder);
    setIsTask(doc.isTask);
    setTagsInput(doc.tags.join(", "));
  }, [doc.id, doc.title, doc.content, doc.status, doc.folder, doc.isTask, doc.tags]);

  const save = useCallback(
    (updates?: Partial<Document>) => {
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const updatedDoc: Document = {
        ...doc,
        title: updates?.title ?? title,
        content: updates?.content ?? content,
        status: updates?.status ?? status,
        folder: updates?.folder ?? folder,
        isTask: updates?.isTask ?? isTask,
        tags: updates?.tags ?? tags,
        modified: new Date().toISOString(),
      };
      onUpdate(updatedDoc);
    },
    [doc, title, content, status, folder, isTask, tagsInput, onUpdate]
  );

  const debouncedSave = useCallback(
    (updates?: Partial<Document>) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => save(updates), 2000);
    },
    [save]
  );

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleContentChange = (value: string) => {
    setContent(value);
    debouncedSave({ content: value });
  };

  const handleTitleChange = (value: string) => {
    setTitle(value);
    debouncedSave({ title: value });
  };

  const handleStatusChange = (newStatus: Status) => {
    setStatus(newStatus);
    save({ status: newStatus });
  };

  const handleTaskToggle = () => {
    const newIsTask = !isTask;
    setIsTask(newIsTask);
    save({ isTask: newIsTask });
  };

  const handleFolderChange = (newFolder: string) => {
    setFolder(newFolder);
    save({ folder: newFolder });
  };

  const handleBlur = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    save();
  };

  const handleDelete = async () => {
    await onDelete(doc.id);
    onBack();
  };

  return (
    <div className="flex-1 flex flex-col bg-content overflow-hidden">
      {/* Top bar */}
      <div className="border-b border-border px-6 py-3">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="text-text-muted hover:text-text-secondary text-sm"
          >
            &larr; Back
          </button>

          <input
            type="text"
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            onBlur={handleBlur}
            className="flex-1 text-lg font-semibold text-text bg-transparent outline-none border-none focus:ring-0"
            placeholder="Document title..."
          />

          <div className="flex items-center gap-3">
            {/* Task toggle */}
            <label className="flex items-center gap-1.5 text-sm text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={isTask}
                onChange={handleTaskToggle}
                className="rounded border-border"
              />
              Task
            </label>

            {/* Status dropdown */}
            <select
              value={status}
              onChange={(e) => handleStatusChange(e.target.value as Status)}
              className="text-sm border border-border rounded-md px-2 py-1 bg-input-bg text-text outline-none focus:ring-1 focus:ring-accent"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Delete */}
            <div className="relative">
              <button
                onClick={() => setShowDeleteConfirm(!showDeleteConfirm)}
                className="text-text-muted hover:text-red-500 transition-colors p-1"
                title="Delete document"
              >
                <Trash2 size={16} />
              </button>
              {showDeleteConfirm && (
                <div className="absolute right-0 top-full mt-1 bg-surface border border-border rounded-lg shadow-lg p-3 z-10 w-48">
                  <p className="text-sm text-text mb-2">Delete this document?</p>
                  <div className="flex gap-2">
                    <button
                      onClick={handleDelete}
                      className="flex-1 bg-red-500 hover:bg-red-600 text-white text-xs py-1 rounded"
                    >
                      Delete
                    </button>
                    <button
                      onClick={() => setShowDeleteConfirm(false)}
                      className="flex-1 bg-surface-alt hover:bg-hover-bg text-text-secondary text-xs py-1 rounded"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Tags & Folder */}
        <div className="mt-2 flex items-center gap-4">
          <div className="flex items-center gap-2 flex-1">
            <span className="text-xs text-text-muted">Tags:</span>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              onBlur={handleBlur}
              className="flex-1 text-sm text-text-secondary bg-transparent outline-none placeholder-text-muted"
              placeholder="comma-separated tags..."
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-muted">Folder:</span>
            <select
              value={folder}
              onChange={(e) => handleFolderChange(e.target.value)}
              className="text-sm border border-border rounded-md px-2 py-0.5 bg-input-bg text-text outline-none focus:ring-1 focus:ring-accent"
            >
              {folders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
              {folder && !folders.includes(folder) && (
                <option value={folder}>{folder}</option>
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="border-b border-border px-6 flex gap-1">
        <button
          onClick={() => setActiveTab("edit")}
          className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "edit"
              ? "border-accent text-accent"
              : "border-transparent text-text-secondary hover:text-text"
          }`}
        >
          <Edit3 size={14} />
          Edit
        </button>
        <button
          onClick={() => setActiveTab("preview")}
          className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "preview"
              ? "border-accent text-accent"
              : "border-transparent text-text-secondary hover:text-text"
          }`}
        >
          <Eye size={14} />
          Preview
        </button>
      </div>

      {/* Editor / Preview */}
      <div className="flex-1 overflow-hidden">
        {activeTab === "edit" ? (
          <textarea
            value={content}
            onChange={(e) => handleContentChange(e.target.value)}
            onBlur={handleBlur}
            className="w-full h-full p-6 text-text bg-content resize-none outline-none font-mono text-sm leading-relaxed"
            placeholder="Write your markdown here..."
          />
        ) : (
          <div className="w-full h-full overflow-y-auto p-6">
            <div className="max-w-3xl mx-auto markdown-preview prose text-text">
              {content ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {content}
                </ReactMarkdown>
              ) : (
                <p className="text-text-muted italic">Nothing to preview</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
