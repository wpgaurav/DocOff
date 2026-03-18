use chrono::Utc;
use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fmt;
use std::fs;
use std::os::fd::{FromRawFd, RawFd};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::str::FromStr;
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager, State};
use uuid::Uuid;
use walkdir::WalkDir;

// ---------------------------------------------------------------------------
// Status enum
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum Status {
    Todo,
    InProgress,
    Review,
    Done,
}

impl fmt::Display for Status {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Status::Todo => write!(f, "todo"),
            Status::InProgress => write!(f, "in-progress"),
            Status::Review => write!(f, "review"),
            Status::Done => write!(f, "done"),
        }
    }
}

impl FromStr for Status {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.trim().to_lowercase().as_str() {
            "todo" => Ok(Status::Todo),
            "inprogress" | "in_progress" | "in-progress" => Ok(Status::InProgress),
            "review" => Ok(Status::Review),
            "done" => Ok(Status::Done),
            other => Err(format!("Unknown status: {}", other)),
        }
    }
}

// ---------------------------------------------------------------------------
// Document model
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub id: String,
    pub title: String,
    pub content: String,
    pub tags: Vec<String>,
    pub folder: String,
    pub status: Status,
    pub is_task: bool,
    pub due_date: Option<String>,
    pub created: String,
    pub modified: String,
    pub file_path: String,
}

// ---------------------------------------------------------------------------
// App settings
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub documents_dir: String,
    pub assets_dir: String,
    pub default_folder: String,
    pub theme: String, // "system", "light", "dark"
}

impl AppSettings {
    fn defaults(docs_dir: &str) -> Self {
        let assets = PathBuf::from(docs_dir)
            .join(".docoff")
            .join("assets");
        AppSettings {
            documents_dir: docs_dir.to_string(),
            assets_dir: assets.to_string_lossy().to_string(),
            default_folder: "Uncategorized".to_string(),
            theme: "system".to_string(),
        }
    }
}

fn config_dir(docs_dir: &str) -> PathBuf {
    PathBuf::from(docs_dir).join(".docoff")
}

fn settings_path(docs_dir: &str) -> PathBuf {
    config_dir(docs_dir).join("settings.json")
}

fn load_settings(docs_dir: &str) -> AppSettings {
    let path = settings_path(docs_dir);
    if path.exists() {
        if let Ok(data) = fs::read_to_string(&path) {
            if let Ok(settings) = serde_json::from_str::<AppSettings>(&data) {
                return settings;
            }
        }
    }
    AppSettings::defaults(docs_dir)
}

fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let dir = config_dir(&settings.documents_dir);
    ensure_dir_exists(&dir)?;
    let path = dir.join("settings.json");
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {}", e))?;
    fs::write(&path, json)
        .map_err(|e| format!("Failed to write settings: {}", e))
}

// ---------------------------------------------------------------------------
// Terminal session
// ---------------------------------------------------------------------------

pub struct TerminalSession {
    pub master_fd: RawFd,
    pub child: Option<std::process::Child>,
}

// SAFETY: RawFd is just an i32 (Send+Sync), Child is Send.
// The master_fd is only accessed behind a Mutex.
unsafe impl Send for TerminalSession {}

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------

pub struct AppState {
    pub documents: Arc<Mutex<HashMap<String, Document>>>,
    pub documents_dir: Arc<Mutex<String>>,
    pub settings: Arc<Mutex<AppSettings>>,
    pub terminals: Arc<Mutex<HashMap<String, TerminalSession>>>,
    pub _watcher: Arc<Mutex<Option<RecommendedWatcher>>>,
}

// ---------------------------------------------------------------------------
// File I/O helpers
// ---------------------------------------------------------------------------

fn default_documents_dir() -> PathBuf {
    dirs_next().join("DocOff")
}

/// Return the user's home directory.
fn dirs_next() -> PathBuf {
    match std::env::var("HOME") {
        Ok(home) => PathBuf::from(home),
        Err(_) => PathBuf::from("."),
    }
}

fn ensure_dir_exists(dir: &Path) -> Result<(), String> {
    if !dir.exists() {
        fs::create_dir_all(dir)
            .map_err(|e| format!("Failed to create directory {}: {}", dir.display(), e))?;
    }
    Ok(())
}

fn sanitize_filename(title: &str) -> String {
    title
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' || c == ' ' { c } else { '_' })
        .collect::<String>()
        .trim()
        .to_string()
}

fn write_document_to_disk(doc: &Document) -> Result<(), String> {
    let tags_str = doc
        .tags
        .iter()
        .map(|t| format!("  - {}", t))
        .collect::<Vec<_>>()
        .join("\n");

    let due_date_line = match &doc.due_date {
        Some(d) => format!("due_date: {}\n", d),
        None => String::new(),
    };

    let frontmatter = format!(
        "---\n\
         id: {}\n\
         title: {}\n\
         tags:\n\
         {}\n\
         folder: {}\n\
         status: {}\n\
         is_task: {}\n\
         {}\
         created: {}\n\
         modified: {}\n\
         ---\n",
        doc.id,
        doc.title,
        if tags_str.is_empty() { "  []".to_string() } else { tags_str },
        doc.folder,
        doc.status,
        doc.is_task,
        due_date_line,
        doc.created,
        doc.modified,
    );

    let file_content = format!("{}\n{}", frontmatter, doc.content);

    if let Some(parent) = Path::new(&doc.file_path).parent() {
        ensure_dir_exists(parent)?;
    }

    fs::write(&doc.file_path, &file_content)
        .map_err(|e| format!("Failed to write file {}: {}", doc.file_path, e))
}

fn parse_frontmatter_value(line: &str) -> String {
    if let Some(idx) = line.find(':') {
        line[idx + 1..].trim().to_string()
    } else {
        String::new()
    }
}

fn parse_document_from_file(path: &Path) -> Option<Document> {
    let raw = fs::read_to_string(path).ok()?;
    let trimmed = raw.trim_start();

    if !trimmed.starts_with("---") {
        let title = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        let now = Utc::now().to_rfc3339();
        return Some(Document {
            id: Uuid::new_v4().to_string(),
            title,
            content: raw,
            tags: vec![],
            folder: String::new(),
            status: Status::Todo,
            is_task: false,
            due_date: None,
            created: now.clone(),
            modified: now,
            file_path: path.to_string_lossy().to_string(),
        });
    }

    let after_first = &trimmed[3..];
    let end_idx = after_first.find("\n---")?;
    let frontmatter_block = &after_first[..end_idx];
    let body_start = 3 + end_idx + 4;
    let content = if body_start < trimmed.len() {
        trimmed[body_start..].trim_start_matches('\n').to_string()
    } else {
        String::new()
    };

    let mut id = String::new();
    let mut title = String::new();
    let mut tags: Vec<String> = vec![];
    let mut folder = String::new();
    let mut status_str = String::from("Todo");
    let mut is_task = false;
    let mut due_date: Option<String> = None;
    let mut created = String::new();
    let mut modified = String::new();
    let mut in_tags = false;

    for line in frontmatter_block.lines() {
        let trimmed_line = line.trim();

        if in_tags {
            if trimmed_line.starts_with("- ") {
                let tag = trimmed_line.trim_start_matches("- ").trim().to_string();
                if !tag.is_empty() {
                    tags.push(tag);
                }
                continue;
            } else if trimmed_line == "[]" {
                in_tags = false;
                continue;
            } else {
                in_tags = false;
            }
        }

        if trimmed_line.starts_with("id:") {
            id = parse_frontmatter_value(trimmed_line);
        } else if trimmed_line.starts_with("title:") {
            title = parse_frontmatter_value(trimmed_line);
        } else if trimmed_line.starts_with("tags:") {
            let val = parse_frontmatter_value(trimmed_line);
            if val == "[]" || val.is_empty() {
                tags = vec![];
                if val.is_empty() {
                    in_tags = true;
                }
            } else {
                tags = val.split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
            }
        } else if trimmed_line.starts_with("folder:") {
            folder = parse_frontmatter_value(trimmed_line);
        } else if trimmed_line.starts_with("status:") {
            status_str = parse_frontmatter_value(trimmed_line);
        } else if trimmed_line.starts_with("is_task:") {
            is_task = parse_frontmatter_value(trimmed_line).to_lowercase() == "true";
        } else if trimmed_line.starts_with("due_date:") {
            let val = parse_frontmatter_value(trimmed_line);
            due_date = if val.is_empty() { None } else { Some(val) };
        } else if trimmed_line.starts_with("created:") {
            created = parse_frontmatter_value(trimmed_line);
        } else if trimmed_line.starts_with("modified:") {
            modified = parse_frontmatter_value(trimmed_line);
        }
    }

    let now = Utc::now().to_rfc3339();
    if id.is_empty() {
        id = Uuid::new_v4().to_string();
    }
    if title.is_empty() {
        title = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
    }
    if created.is_empty() {
        created = now.clone();
    }
    if modified.is_empty() {
        modified = now;
    }

    let status = Status::from_str(&status_str).unwrap_or(Status::Todo);

    Some(Document {
        id,
        title,
        content,
        tags,
        folder,
        status,
        is_task,
        due_date,
        created,
        modified,
        file_path: path.to_string_lossy().to_string(),
    })
}

fn scan_directory(dir: &Path) -> Vec<Document> {
    let mut docs = Vec::new();
    if !dir.exists() {
        return docs;
    }
    for entry in WalkDir::new(dir)
        .into_iter()
        .filter_entry(|e| {
            // Skip hidden directories (like .docoff)
            !e.file_name()
                .to_str()
                .is_some_and(|s| s.starts_with('.'))
        })
        .filter_map(|e| e.ok())
    {
        let path = entry.path();
        if path.is_file() && path.extension().is_some_and(|ext| ext == "md") {
            if let Some(doc) = parse_document_from_file(path) {
                docs.push(doc);
            }
        }
    }
    docs
}

// ---------------------------------------------------------------------------
// Tauri commands — documents
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_documents(state: State<'_, AppState>) -> Vec<Document> {
    let store = state.documents.lock().unwrap();
    store.values().cloned().collect()
}

#[tauri::command]
fn get_document(id: String, state: State<'_, AppState>) -> Option<Document> {
    let store = state.documents.lock().unwrap();
    store.get(&id).cloned()
}

#[tauri::command]
fn create_document(
    title: String,
    folder: String,
    tags: Vec<String>,
    status: String,
    #[allow(non_snake_case)] isTask: bool,
    state: State<'_, AppState>,
) -> Result<Document, String> {
    let is_task = isTask;
    let now = Utc::now().to_rfc3339();
    let id = Uuid::new_v4().to_string();
    let status_enum = Status::from_str(&status).unwrap_or(Status::Todo);

    let docs_dir = state.documents_dir.lock().unwrap().clone();
    let folder_path = if folder.is_empty() {
        PathBuf::from(&docs_dir)
    } else {
        PathBuf::from(&docs_dir).join(&folder)
    };
    ensure_dir_exists(&folder_path)?;

    let filename = format!("{}.md", sanitize_filename(&title));
    let file_path = folder_path.join(&filename);

    let doc = Document {
        id: id.clone(),
        title,
        content: String::new(),
        tags,
        folder,
        status: status_enum,
        is_task,
        due_date: None,
        created: now.clone(),
        modified: now,
        file_path: file_path.to_string_lossy().to_string(),
    };

    write_document_to_disk(&doc)?;

    let mut store = state.documents.lock().unwrap();
    store.insert(id, doc.clone());
    Ok(doc)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn update_document(
    id: String,
    title: Option<String>,
    content: Option<String>,
    tags: Option<Vec<String>>,
    folder: Option<String>,
    status: Option<String>,
    #[allow(non_snake_case)] isTask: Option<bool>,
    #[allow(non_snake_case)] dueDate: Option<String>,
    state: State<'_, AppState>,
) -> Result<Option<Document>, String> {
    let is_task = isTask;
    let due_date = dueDate;
    let mut store = state.documents.lock().unwrap();
    let doc = match store.get_mut(&id) {
        Some(d) => d,
        None => return Ok(None),
    };

    let now = Utc::now().to_rfc3339();
    doc.modified = now;

    if let Some(t) = title {
        doc.title = t;
    }
    if let Some(c) = content {
        doc.content = c;
    }
    if let Some(tg) = tags {
        doc.tags = tg;
    }
    if let Some(f) = folder {
        let docs_dir = state.documents_dir.lock().unwrap().clone();
        let folder_path = if f.is_empty() {
            PathBuf::from(&docs_dir)
        } else {
            PathBuf::from(&docs_dir).join(&f)
        };
        ensure_dir_exists(&folder_path)?;

        let filename = format!("{}.md", sanitize_filename(&doc.title));
        let new_path = folder_path.join(&filename);

        let old_path = doc.file_path.clone();
        let new_path_str = new_path.to_string_lossy().to_string();
        if old_path != new_path_str {
            let _ = fs::remove_file(&old_path);
        }

        doc.folder = f;
        doc.file_path = new_path_str;
    }
    if let Some(s) = status {
        doc.status = Status::from_str(&s).unwrap_or(doc.status.clone());
    }
    if let Some(it) = is_task {
        doc.is_task = it;
    }
    if let Some(dd) = due_date {
        doc.due_date = if dd.is_empty() { None } else { Some(dd) };
    }

    let updated = doc.clone();
    write_document_to_disk(&updated)?;
    Ok(Some(updated))
}

#[tauri::command]
fn delete_document(id: String, state: State<'_, AppState>) -> bool {
    let mut store = state.documents.lock().unwrap();
    if let Some(doc) = store.remove(&id) {
        let _ = fs::remove_file(&doc.file_path);
        true
    } else {
        false
    }
}

#[tauri::command]
fn list_tags(state: State<'_, AppState>) -> Vec<String> {
    let store = state.documents.lock().unwrap();
    let mut tags: Vec<String> = store
        .values()
        .flat_map(|d| d.tags.iter().cloned())
        .collect::<std::collections::HashSet<String>>()
        .into_iter()
        .collect();
    tags.sort();
    tags
}

#[tauri::command]
fn list_folders(state: State<'_, AppState>) -> Vec<String> {
    let docs_dir = state.documents_dir.lock().unwrap().clone();
    let mut folder_set = std::collections::HashSet::new();

    // Folders from documents
    let store = state.documents.lock().unwrap();
    for doc in store.values() {
        if !doc.folder.is_empty() {
            folder_set.insert(doc.folder.clone());
        }
    }
    drop(store);

    // Folders from filesystem (top-level subdirectories)
    let base = PathBuf::from(&docs_dir);
    if let Ok(entries) = fs::read_dir(&base) {
        for entry in entries.flatten() {
            if entry.path().is_dir() {
                if let Some(name) = entry.file_name().to_str() {
                    if !name.starts_with('.') {
                        folder_set.insert(name.to_string());
                    }
                }
            }
        }
    }

    let mut folders: Vec<String> = folder_set.into_iter().collect();
    folders.sort();
    folders
}

#[tauri::command]
fn create_folder(name: String, state: State<'_, AppState>) -> Result<String, String> {
    let name = name.trim().to_string();
    if name.is_empty() {
        return Err("Folder name cannot be empty".to_string());
    }
    let docs_dir = state.documents_dir.lock().unwrap().clone();
    let folder_path = PathBuf::from(&docs_dir).join(&name);
    ensure_dir_exists(&folder_path)?;
    Ok(name)
}

#[tauri::command]
fn get_documents_by_tag(tag: String, state: State<'_, AppState>) -> Vec<Document> {
    let store = state.documents.lock().unwrap();
    store
        .values()
        .filter(|d| d.tags.contains(&tag))
        .cloned()
        .collect()
}

#[tauri::command]
fn get_documents_by_folder(folder: String, state: State<'_, AppState>) -> Vec<Document> {
    let store = state.documents.lock().unwrap();
    store
        .values()
        .filter(|d| d.folder == folder)
        .cloned()
        .collect()
}

#[tauri::command]
fn get_documents_by_status(status: String, state: State<'_, AppState>) -> Vec<Document> {
    let status_enum = Status::from_str(&status).unwrap_or(Status::Todo);
    let store = state.documents.lock().unwrap();
    store
        .values()
        .filter(|d| d.status == status_enum)
        .cloned()
        .collect()
}

#[tauri::command]
fn get_tasks(state: State<'_, AppState>) -> Vec<Document> {
    let store = state.documents.lock().unwrap();
    store
        .values()
        .filter(|d| d.is_task)
        .cloned()
        .collect()
}

#[tauri::command]
fn search_documents(query: String, state: State<'_, AppState>) -> Vec<Document> {
    let store = state.documents.lock().unwrap();
    let q = query.to_lowercase();
    store
        .values()
        .filter(|d| {
            d.title.to_lowercase().contains(&q) || d.content.to_lowercase().contains(&q)
        })
        .cloned()
        .collect()
}

#[tauri::command]
fn set_documents_dir(path: String, state: State<'_, AppState>) -> Result<(), String> {
    let dir = PathBuf::from(&path);
    ensure_dir_exists(&dir)?;

    let docs = scan_directory(&dir);
    let mut store = state.documents.lock().unwrap();
    store.clear();
    for doc in docs {
        store.insert(doc.id.clone(), doc);
    }

    let mut dir_lock = state.documents_dir.lock().unwrap();
    *dir_lock = path;
    Ok(())
}

#[tauri::command]
fn get_documents_dir(state: State<'_, AppState>) -> String {
    state.documents_dir.lock().unwrap().clone()
}

// ---------------------------------------------------------------------------
// Tauri commands — settings
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> AppSettings {
    state.settings.lock().unwrap().clone()
}

#[tauri::command]
fn update_settings(
    #[allow(non_snake_case)] documentsDir: Option<String>,
    #[allow(non_snake_case)] assetsDir: Option<String>,
    #[allow(non_snake_case)] defaultFolder: Option<String>,
    theme: Option<String>,
    state: State<'_, AppState>,
) -> Result<AppSettings, String> {
    let mut settings = state.settings.lock().unwrap();

    if let Some(d) = documentsDir {
        let dir = PathBuf::from(&d);
        ensure_dir_exists(&dir)?;
        settings.documents_dir = d.clone();
        // Re-index documents from new directory
        let docs = scan_directory(&dir);
        let mut store = state.documents.lock().unwrap();
        store.clear();
        for doc in docs {
            store.insert(doc.id.clone(), doc);
        }
        let mut dir_lock = state.documents_dir.lock().unwrap();
        *dir_lock = d;
    }
    if let Some(a) = assetsDir {
        let dir = PathBuf::from(&a);
        ensure_dir_exists(&dir)?;
        settings.assets_dir = a;
    }
    if let Some(f) = defaultFolder {
        settings.default_folder = f;
    }
    if let Some(t) = theme {
        settings.theme = t;
    }

    save_settings(&settings)?;
    Ok(settings.clone())
}

// ---------------------------------------------------------------------------
// Tauri commands — file import
// ---------------------------------------------------------------------------

#[tauri::command]
fn import_file(
    #[allow(non_snake_case)] filePath: String,
    #[allow(non_snake_case)] targetFolder: String,
    state: State<'_, AppState>,
) -> Result<Document, String> {
    let path = Path::new(&filePath);
    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let (title, content) = match extension.as_str() {
        "md" | "markdown" => {
            let raw = fs::read_to_string(path)
                .map_err(|e| format!("Failed to read file: {}", e))?;
            let title = path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            // Strip existing frontmatter if present
            let clean = strip_frontmatter(&raw);
            (title, clean)
        }
        "docx" | "doc" => {
            let output = Command::new("pandoc")
                .args([&filePath, "-t", "markdown", "--wrap=none"])
                .output()
                .map_err(|_| {
                    "pandoc is required to import .docx/.doc files.\n\
                     Install with: brew install pandoc"
                        .to_string()
                })?;

            if !output.status.success() {
                return Err(format!(
                    "pandoc conversion failed: {}",
                    String::from_utf8_lossy(&output.stderr)
                ));
            }

            let content = String::from_utf8_lossy(&output.stdout).to_string();
            let title = path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            (title, content)
        }
        "txt" | "text" => {
            let raw = fs::read_to_string(path)
                .map_err(|e| format!("Failed to read file: {}", e))?;
            let title = path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            (title, raw)
        }
        _ => {
            return Err(format!(
                "Unsupported file type: .{}. Supported: .md, .docx, .doc, .txt",
                extension
            ))
        }
    };

    let now = Utc::now().to_rfc3339();
    let id = Uuid::new_v4().to_string();
    let docs_dir = state.documents_dir.lock().unwrap().clone();
    let folder = if targetFolder.is_empty() {
        "Uncategorized".to_string()
    } else {
        targetFolder
    };
    let folder_path = PathBuf::from(&docs_dir).join(&folder);
    ensure_dir_exists(&folder_path)?;

    let filename = format!("{}.md", sanitize_filename(&title));
    let file_path = folder_path.join(&filename);

    let doc = Document {
        id: id.clone(),
        title,
        content,
        tags: vec![],
        folder,
        status: Status::Todo,
        is_task: false,
        due_date: None,
        created: now.clone(),
        modified: now,
        file_path: file_path.to_string_lossy().to_string(),
    };

    write_document_to_disk(&doc)?;

    let mut store = state.documents.lock().unwrap();
    store.insert(id, doc.clone());
    Ok(doc)
}

fn strip_frontmatter(raw: &str) -> String {
    let trimmed = raw.trim_start();
    if !trimmed.starts_with("---") {
        return raw.to_string();
    }
    if let Some(end) = trimmed[3..].find("\n---") {
        let body_start = 3 + end + 4;
        if body_start < trimmed.len() {
            return trimmed[body_start..].trim_start_matches('\n').to_string();
        }
    }
    raw.to_string()
}

// ---------------------------------------------------------------------------
// Tauri commands — terminal
// ---------------------------------------------------------------------------

#[tauri::command]
fn terminal_spawn(
    cwd: String,
    cols: u16,
    rows: u16,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let mut master_fd: libc::c_int = 0;
    let mut slave_fd: libc::c_int = 0;

    let mut ws = libc::winsize {
        ws_row: rows,
        ws_col: cols,
        ws_xpixel: 0,
        ws_ypixel: 0,
    };

    let result = unsafe {
        libc::openpty(
            &mut master_fd,
            &mut slave_fd,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &mut ws,
        )
    };

    if result != 0 {
        return Err("Failed to open PTY".to_string());
    }

    // Dup slave FDs for stdout/stderr before they get consumed
    let slave_out = unsafe { libc::dup(slave_fd) };
    let slave_err = unsafe { libc::dup(slave_fd) };
    if slave_out < 0 || slave_err < 0 {
        unsafe {
            libc::close(master_fd);
            libc::close(slave_fd);
        }
        return Err("Failed to duplicate slave FD".to_string());
    }

    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".to_string());

    let mut cmd = Command::new(&shell);
    cmd.arg("-l")
        .current_dir(&cwd)
        .env("TERM", "xterm-256color")
        .stdin(unsafe { Stdio::from_raw_fd(slave_fd) })
        .stdout(unsafe { Stdio::from_raw_fd(slave_out) })
        .stderr(unsafe { Stdio::from_raw_fd(slave_err) });

    unsafe {
        cmd.pre_exec(|| {
            libc::setsid();
            Ok(())
        });
    }

    let child = cmd.spawn().map_err(|e| {
        unsafe { libc::close(master_fd); }
        format!("Failed to spawn shell: {}", e)
    })?;

    let id = Uuid::new_v4().to_string();

    // Store session
    {
        let mut terminals = state.terminals.lock().unwrap();
        terminals.insert(
            id.clone(),
            TerminalSession {
                master_fd,
                child: Some(child),
            },
        );
    }

    // Spawn reader thread
    let id_for_reader = id.clone();
    let master_fd_reader = master_fd;
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            let n = unsafe {
                libc::read(
                    master_fd_reader,
                    buf.as_mut_ptr() as *mut libc::c_void,
                    buf.len(),
                )
            };
            if n <= 0 {
                break;
            }
            let data = String::from_utf8_lossy(&buf[..n as usize]).to_string();
            let event_name = format!("terminal-output-{}", id_for_reader);
            let _ = app.emit(&event_name, &data);
        }
    });

    Ok(id)
}

#[tauri::command]
fn terminal_write(
    id: String,
    data: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let terminals = state.terminals.lock().unwrap();
    let session = terminals.get(&id).ok_or("Terminal not found")?;

    let bytes = data.as_bytes();
    let written = unsafe {
        libc::write(
            session.master_fd,
            bytes.as_ptr() as *const libc::c_void,
            bytes.len(),
        )
    };

    if written < 0 {
        return Err("Failed to write to terminal".to_string());
    }
    Ok(())
}

#[tauri::command]
fn terminal_resize(
    id: String,
    cols: u16,
    rows: u16,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let terminals = state.terminals.lock().unwrap();
    let session = terminals.get(&id).ok_or("Terminal not found")?;

    let ws = libc::winsize {
        ws_row: rows,
        ws_col: cols,
        ws_xpixel: 0,
        ws_ypixel: 0,
    };

    let result = unsafe { libc::ioctl(session.master_fd, libc::TIOCSWINSZ, &ws) };
    if result < 0 {
        return Err("Failed to resize terminal".to_string());
    }
    Ok(())
}

#[tauri::command]
fn terminal_kill(id: String, state: State<'_, AppState>) -> Result<(), String> {
    let mut terminals = state.terminals.lock().unwrap();
    if let Some(mut session) = terminals.remove(&id) {
        // Kill child FIRST — this closes the slave side of the PTY,
        // which makes the reader thread's read() return 0 (EOF).
        // On macOS, closing the master FD while read() is blocked
        // does NOT unblock the read (POSIX undefined behavior).
        if let Some(ref mut child) = session.child {
            let _ = child.kill();
            let _ = child.wait(); // Reap zombie, unblocks master read
        }
        // Now safe to close master FD — reader thread has exited
        unsafe {
            libc::close(session.master_fd);
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// App entry
// ---------------------------------------------------------------------------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let docs_dir = default_documents_dir();
    let _ = ensure_dir_exists(&docs_dir);

    let settings = load_settings(&docs_dir.to_string_lossy());

    // Ensure assets directory exists
    let _ = ensure_dir_exists(Path::new(&settings.assets_dir));

    let documents = scan_directory(&docs_dir);
    let mut map = HashMap::new();
    for doc in documents {
        map.insert(doc.id.clone(), doc);
    }

    let documents_arc = Arc::new(Mutex::new(map));
    let documents_dir_arc = Arc::new(Mutex::new(docs_dir.to_string_lossy().to_string()));

    let app_state = AppState {
        documents: documents_arc.clone(),
        documents_dir: documents_dir_arc.clone(),
        settings: Arc::new(Mutex::new(settings)),
        terminals: Arc::new(Mutex::new(HashMap::new())),
        _watcher: Arc::new(Mutex::new(None)),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(app_state)
        .setup(move |app| {
            // --- File watcher: detect files added via Finder ---
            let docs_for_watcher = documents_arc.clone();
            let dir_for_watcher = documents_dir_arc.clone();
            let app_handle = app.handle().clone();

            let mut watcher = notify::recommended_watcher(
                move |res: Result<Event, notify::Error>| {
                    if let Ok(event) = res {
                        let dominated_by_create = matches!(
                            event.kind,
                            EventKind::Create(_) | EventKind::Modify(_)
                        );
                        if !dominated_by_create {
                            return;
                        }

                        let docs_dir = dir_for_watcher.lock().unwrap().clone();
                        let base = PathBuf::from(&docs_dir);
                        let mut changed = false;

                        for path in &event.paths {
                            // Skip hidden dirs / .docoff
                            if path
                                .strip_prefix(&base)
                                .ok()
                                .and_then(|rel| rel.to_str())
                                .is_some_and(|s| s.starts_with('.'))
                            {
                                continue;
                            }

                            if !path.is_file() {
                                continue;
                            }

                            let ext = path
                                .extension()
                                .and_then(|e| e.to_str())
                                .unwrap_or("")
                                .to_lowercase();

                            // Only handle markdown files (non-md files need explicit import via drag-drop)
                            if ext != "md" && ext != "markdown" {
                                continue;
                            }

                            // Check if we already track this file
                            {
                                let store = docs_for_watcher.lock().unwrap();
                                let path_str = path.to_string_lossy().to_string();
                                if store.values().any(|d| d.file_path == path_str) {
                                    continue;
                                }
                            }

                            // Parse the file; if it lacks frontmatter, add it
                            if let Some(mut doc) = parse_document_from_file(path) {
                                // Derive folder from parent directory relative to docs_dir
                                if let Ok(rel) = path.strip_prefix(&base) {
                                    if let Some(parent) = rel.parent() {
                                        let folder = parent.to_string_lossy().to_string();
                                        if !folder.is_empty() {
                                            doc.folder = folder;
                                        }
                                    }
                                }

                                // Write frontmatter back to the file
                                let _ = write_document_to_disk(&doc);

                                let mut store = docs_for_watcher.lock().unwrap();
                                store.insert(doc.id.clone(), doc);
                                changed = true;
                            }
                        }

                        if changed {
                            let _ = app_handle.emit("documents-changed", ());
                        }
                    }
                },
            )
            .expect("Failed to create file watcher");

            watcher
                .watch(&docs_dir, RecursiveMode::Recursive)
                .expect("Failed to watch documents directory");

            // Store watcher to keep it alive
            let state: State<AppState> = app.state();
            *state._watcher.lock().unwrap() = Some(watcher);
            // Build macOS-native menu bar
            let new_doc = MenuItem::with_id(
                app,
                "new-document",
                "New Document",
                true,
                Some("CmdOrCtrl+N"),
            )?;

            let file_menu = Submenu::with_items(
                app,
                "File",
                true,
                &[
                    &new_doc,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::close_window(app, Some("Close Window"))?,
                ],
            )?;

            let edit_menu = Submenu::with_items(
                app,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::undo(app, None)?,
                    &PredefinedMenuItem::redo(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::cut(app, None)?,
                    &PredefinedMenuItem::copy(app, None)?,
                    &PredefinedMenuItem::paste(app, None)?,
                    &PredefinedMenuItem::select_all(app, None)?,
                ],
            )?;

            let window_menu = Submenu::with_items(
                app,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(app, None)?,
                    &PredefinedMenuItem::maximize(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::fullscreen(app, None)?,
                ],
            )?;

            let menu = Menu::with_items(app, &[&file_menu, &edit_menu, &window_menu])?;
            app.set_menu(menu)?;

            app.on_menu_event(move |app_handle, event| {
                if event.id().as_ref() == "new-document" {
                    let _ = app_handle.emit("menu-new-document", ());
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_documents,
            get_document,
            create_document,
            update_document,
            delete_document,
            list_tags,
            list_folders,
            create_folder,
            get_documents_by_tag,
            get_documents_by_folder,
            get_documents_by_status,
            get_tasks,
            search_documents,
            set_documents_dir,
            get_documents_dir,
            get_settings,
            update_settings,
            import_file,
            terminal_spawn,
            terminal_write,
            terminal_resize,
            terminal_kill,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
