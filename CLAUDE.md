# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

DocOff is a Tauri v2 desktop app for managing markdown documents. Core features: tags, kanban boards, folders, and tasks — all stored as local markdown files with YAML frontmatter.

## Architecture

- **Frontend**: React + TypeScript + Vite, located in `src/`
- **Backend**: Rust (Tauri v2), located in `src-tauri/`
- **Storage**: Local filesystem — markdown files with YAML frontmatter for metadata (tags, status, dates, kanban column). No external database; an in-memory `HashMap<String, Document>` index is built on startup by scanning `~/DocOff`.
- **State Management**: Zustand store in `src/stores/documentStore.ts`
- **Styling**: Tailwind CSS v4 via `@tailwindcss/vite` plugin
- **Markdown**: `react-markdown` with `remark-gfm` for rendering

### Key Modules

- `src-tauri/src/lib.rs` — All Rust code: Document model, AppState, file I/O helpers, 14 Tauri commands, app setup
- `src/stores/documentStore.ts` — Single Zustand store wrapping all Tauri invoke calls
- `src/components/Editor.tsx` — Split-pane markdown editor with auto-save
- `src/components/KanbanBoard.tsx` — Four-column kanban (Todo, In Progress, Review, Done)
- `src/components/FolderView.tsx` — Folder browser with document list
- `src/components/TaskList.tsx` — Task list with completion toggling
- `src/components/Sidebar.tsx` — Navigation, search, tags, folders, new document

### Document Frontmatter Format

```markdown
---
id: uuid-string
title: My Document
tags:
  - project
  - ideas
folder: /projects/alpha
status: todo
is_task: false
due_date: 2026-04-01
created: 2026-03-17
modified: 2026-03-17
---
```

Status values: `todo`, `in-progress`, `review`, `done`

### IPC Pattern

Frontend calls Rust commands via `@tauri-apps/api/core` invoke. All file I/O happens in Rust. Frontend never accesses the filesystem directly. Rust commands use snake_case; Tauri auto-converts to camelCase for JS invoke.

## Build & Dev Commands

```bash
pnpm install              # Install dependencies
pnpm tauri dev            # Dev server (frontend + Tauri)
pnpm tauri build          # Build production binary
pnpm dev                  # Frontend only (no Tauri shell)
pnpm tsc --noEmit         # Type-check frontend
cd src-tauri && cargo check   # Check Rust compiles
cd src-tauri && cargo clippy  # Rust linting
```

## Conventions

- All document mutations go through Tauri commands — never write files from JS
- Frontmatter is the source of truth for metadata; the in-memory index is rebuilt from it
- Documents directory defaults to `~/DocOff`, configurable via `set_documents_dir` command
- Frontmatter parsing is manual (string-based, no YAML crate) — see `parse_frontmatter` in lib.rs
