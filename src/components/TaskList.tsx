import { CheckSquare, Calendar, Circle, CheckCircle2 } from "lucide-react";
import { useDocumentStore } from "../stores/documentStore";
import { Document, Status } from "../types";

const STATUS_LABELS: Record<Status, string> = {
  todo: "Todo",
  "in-progress": "In Progress",
  review: "Review",
  done: "Done",
};

const STATUS_COLORS: Record<Status, string> = {
  todo: "bg-todo",
  "in-progress": "bg-in-progress",
  review: "bg-review",
  done: "bg-done",
};

export default function TaskList() {
  const { documents, updateDocument, setActiveDocument, setView } =
    useDocumentStore();

  const tasks = documents.filter((d) => d.isTask);

  const toggleComplete = (doc: Document) => {
    const newStatus: Status = doc.status === "done" ? "todo" : "done";
    updateDocument({
      ...doc,
      status: newStatus,
      modified: new Date().toISOString(),
    });
  };

  const openDocument = (id: string) => {
    setActiveDocument(id);
    setView("editor");
  };

  // Group tasks by status
  const activeTasks = tasks.filter((t) => t.status !== "done");
  const completedTasks = tasks.filter((t) => t.status === "done");

  return (
    <div className="flex-1 bg-content overflow-y-auto">
      <div className="max-w-3xl mx-auto p-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-text">Tasks</h2>
            <p className="text-sm text-text-secondary mt-1">
              {activeTasks.length} active, {completedTasks.length} completed
            </p>
          </div>
        </div>

        {tasks.length === 0 ? (
          <div className="text-center py-16">
            <CheckSquare size={48} className="mx-auto text-text-faint mb-4" />
            <p className="text-text-secondary text-lg">No tasks yet</p>
            <p className="text-text-muted text-sm mt-2">
              Mark a document as a task to see it here
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Active tasks */}
            {activeTasks.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-text-secondary uppercase tracking-wider mb-3">
                  Active Tasks
                </h3>
                <div className="space-y-2">
                  {activeTasks.map((task) => (
                    <TaskItem
                      key={task.id}
                      task={task}
                      onToggle={() => toggleComplete(task)}
                      onOpen={() => openDocument(task.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Completed tasks */}
            {completedTasks.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-text-secondary uppercase tracking-wider mb-3">
                  Completed
                </h3>
                <div className="space-y-2">
                  {completedTasks.map((task) => (
                    <TaskItem
                      key={task.id}
                      task={task}
                      onToggle={() => toggleComplete(task)}
                      onOpen={() => openDocument(task.id)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function TaskItem({
  task,
  onToggle,
  onOpen,
}: {
  task: Document;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const isDone = task.status === "done";
  const isOverdue =
    task.dueDate && !isDone && new Date(task.dueDate) < new Date();

  return (
    <div
      className={`flex items-center gap-3 p-4 bg-surface border border-border rounded-lg hover:shadow-sm transition-all group ${
        isDone ? "opacity-60" : ""
      }`}
    >
      {/* Checkbox */}
      <button
        onClick={onToggle}
        className={`shrink-0 transition-colors ${
          isDone
            ? "text-done hover:text-text-muted"
            : "text-text-faint hover:text-done"
        }`}
        title={isDone ? "Mark as incomplete" : "Mark as complete"}
      >
        {isDone ? <CheckCircle2 size={22} /> : <Circle size={22} />}
      </button>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <button
          onClick={onOpen}
          className="w-full text-left"
        >
          <h4
            className={`font-medium text-sm group-hover:text-accent transition-colors ${
              isDone ? "line-through text-text-muted" : "text-text"
            }`}
          >
            {task.title}
          </h4>
        </button>

        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
          {/* Status badge */}
          <span
            className={`${STATUS_COLORS[task.status]} text-white text-xs px-2 py-0.5 rounded-full`}
          >
            {STATUS_LABELS[task.status]}
          </span>

          {/* Tags */}
          {task.tags.map((tag) => (
            <span
              key={tag}
              className="text-xs bg-tag text-tag-text px-1.5 py-0.5 rounded"
            >
              {tag}
            </span>
          ))}

          {/* Due date */}
          {task.dueDate && (
            <span
              className={`flex items-center gap-1 text-xs ${
                isOverdue ? "text-red-500 font-medium" : "text-text-secondary"
              }`}
            >
              <Calendar size={12} />
              {new Date(task.dueDate).toLocaleDateString()}
              {isOverdue && " (overdue)"}
            </span>
          )}
        </div>
      </div>

      {/* Folder */}
      {task.folder && (
        <span className="text-xs text-text-muted shrink-0">{task.folder}</span>
      )}
    </div>
  );
}
