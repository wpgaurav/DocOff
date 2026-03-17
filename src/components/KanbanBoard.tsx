import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  FileText,
  Plus,
} from "lucide-react";
import { useDocumentStore } from "../stores/documentStore";
import { Document, Status } from "../types";

const COLUMNS: { status: Status; label: string; color: string; borderColor: string }[] = [
  { status: "todo", label: "Todo", color: "bg-todo", borderColor: "border-t-todo" },
  { status: "in-progress", label: "In Progress", color: "bg-in-progress", borderColor: "border-t-in-progress" },
  { status: "review", label: "Review", color: "bg-review", borderColor: "border-t-review" },
  { status: "done", label: "Done", color: "bg-done", borderColor: "border-t-done" },
];

const STATUS_ORDER: Status[] = ["todo", "in-progress", "review", "done"];

export default function KanbanBoard() {
  const { documents, updateDocument, createDocument, setActiveDocument, setView } =
    useDocumentStore();

  const moveDocument = (doc: Document, direction: "left" | "right") => {
    const currentIndex = STATUS_ORDER.indexOf(doc.status);
    const newIndex =
      direction === "left"
        ? Math.max(0, currentIndex - 1)
        : Math.min(STATUS_ORDER.length - 1, currentIndex + 1);

    if (newIndex !== currentIndex) {
      updateDocument({
        ...doc,
        status: STATUS_ORDER[newIndex],
        modified: new Date().toISOString(),
      });
    }
  };

  const openDocument = (id: string) => {
    setActiveDocument(id);
    setView("editor");
  };

  return (
    <div className="flex-1 bg-content-secondary overflow-hidden flex flex-col">
      <div className="px-8 pt-6 pb-4">
        <h2 className="text-2xl font-bold text-text">Kanban Board</h2>
        <p className="text-sm text-text-muted mt-1">
          Organize documents by status
        </p>
      </div>

      <div className="flex-1 flex gap-4 px-6 pb-6 overflow-x-auto">
        {COLUMNS.map((column) => {
          const columnDocs = documents.filter(
            (d) => d.status === column.status
          );
          return (
            <KanbanColumn
              key={column.status}
              column={column}
              documents={columnDocs}
              onOpenDocument={openDocument}
              onMoveDocument={moveDocument}
              onCreateDocument={createDocument}
            />
          );
        })}
      </div>
    </div>
  );
}

function KanbanColumn({
  column,
  documents: columnDocs,
  onOpenDocument,
  onMoveDocument,
  onCreateDocument,
}: {
  column: (typeof COLUMNS)[number];
  documents: Document[];
  onOpenDocument: (id: string) => void;
  onMoveDocument: (doc: Document, direction: "left" | "right") => void;
  onCreateDocument: (title: string, options?: { folder?: string; status?: Status; openAfter?: boolean }) => Promise<Document | undefined>;
}) {
  const [showInput, setShowInput] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const handleCreate = async () => {
    if (newTitle.trim()) {
      await onCreateDocument(newTitle.trim(), {
        status: column.status,
        openAfter: false,
      });
      setNewTitle("");
      setShowInput(false);
    }
  };

  return (
    <div
      className={`flex-1 min-w-[250px] bg-surface border border-border rounded-lg border-t-4 ${column.borderColor} flex flex-col`}
    >
      {/* Column header */}
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-text-secondary text-sm">
            {column.label}
          </h3>
          <div className="flex items-center gap-2">
            <span
              className={`${column.color} text-white text-xs px-2 py-0.5 rounded-full`}
            >
              {columnDocs.length}
            </span>
            <button
              onClick={() => setShowInput(true)}
              className="text-text-muted hover:text-accent transition-colors p-0.5 rounded hover:bg-hover-bg"
              title="Add document"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Inline new document input */}
      {showInput && (
        <div className="px-3 pt-3">
          <div className="bg-content-secondary border border-accent/50 rounded-lg p-3">
            <input
              type="text"
              placeholder="Document title..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreate();
                if (e.key === "Escape") {
                  setShowInput(false);
                  setNewTitle("");
                }
              }}
              autoFocus
              className="w-full text-sm bg-input-bg text-text border border-border rounded px-2 py-1.5 outline-none focus:ring-1 focus:ring-accent placeholder-text-muted"
            />
            <div className="flex gap-2 mt-2">
              <button
                onClick={handleCreate}
                className="flex-1 bg-accent hover:bg-accent-hover text-white text-xs py-1.5 rounded transition-colors font-medium"
              >
                Create
              </button>
              <button
                onClick={() => {
                  setShowInput(false);
                  setNewTitle("");
                }}
                className="flex-1 bg-surface-alt hover:bg-hover-bg text-text-secondary text-xs py-1.5 rounded transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cards */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {columnDocs.length === 0 && !showInput ? (
          <div className="text-center py-8">
            <FileText
              size={24}
              className="mx-auto text-text-faint mb-2"
            />
            <p className="text-xs text-text-muted">No documents</p>
          </div>
        ) : (
          columnDocs.map((doc) => (
            <KanbanCard
              key={doc.id}
              document={doc}
              onOpen={() => onOpenDocument(doc.id)}
              onMoveLeft={
                column.status !== "todo"
                  ? () => onMoveDocument(doc, "left")
                  : undefined
              }
              onMoveRight={
                column.status !== "done"
                  ? () => onMoveDocument(doc, "right")
                  : undefined
              }
            />
          ))
        )}
      </div>
    </div>
  );
}

function KanbanCard({
  document: doc,
  onOpen,
  onMoveLeft,
  onMoveRight,
}: {
  document: Document;
  onOpen: () => void;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
}) {
  return (
    <div className="bg-content-secondary border border-border rounded-lg p-3 hover:shadow-sm transition-shadow group">
      <button
        onClick={onOpen}
        className="w-full text-left"
      >
        <h4 className="font-medium text-text text-sm group-hover:text-accent transition-colors truncate">
          {doc.title}
        </h4>
      </button>

      {/* Tags */}
      {doc.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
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

      {/* Due date */}
      {doc.dueDate && (
        <div className="flex items-center gap-1 mt-2 text-xs text-text-secondary">
          <Calendar size={12} />
          {new Date(doc.dueDate).toLocaleDateString()}
        </div>
      )}

      {/* Move buttons */}
      <div className="flex justify-between mt-2 pt-2 border-t border-border opacity-0 group-hover:opacity-100 transition-opacity">
        {onMoveLeft ? (
          <button
            onClick={onMoveLeft}
            className="text-text-muted hover:text-text-secondary p-0.5"
            title="Move left"
          >
            <ArrowLeft size={14} />
          </button>
        ) : (
          <span />
        )}
        {onMoveRight ? (
          <button
            onClick={onMoveRight}
            className="text-text-muted hover:text-text-secondary p-0.5"
            title="Move right"
          >
            <ArrowRight size={14} />
          </button>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}
