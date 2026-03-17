import { useState, useEffect } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  FolderOpen,
  Image,
  Sun,
  Moon,
  Monitor,
  ChevronRight,
} from "lucide-react";
import { useDocumentStore } from "../stores/documentStore";

export default function Settings() {
  const { settings, fetchSettings, updateSettings } = useDocumentStore();
  const [defaultFolder, setDefaultFolder] = useState("");

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  useEffect(() => {
    if (settings) {
      setDefaultFolder(settings.defaultFolder);
    }
  }, [settings]);

  if (!settings) {
    return (
      <div className="flex-1 flex items-center justify-center bg-content">
        <p className="text-text-muted">Loading settings...</p>
      </div>
    );
  }

  const pickDocumentsDir = async () => {
    const selected = await open({ directory: true, title: "Choose Documents Folder" });
    if (selected && typeof selected === "string") {
      await updateSettings({ documentsDir: selected });
    }
  };

  const pickAssetsDir = async () => {
    const selected = await open({ directory: true, title: "Choose Assets Folder" });
    if (selected && typeof selected === "string") {
      await updateSettings({ assetsDir: selected });
    }
  };

  const setTheme = async (theme: "system" | "light" | "dark") => {
    await updateSettings({ theme });
  };

  const handleDefaultFolderBlur = async () => {
    if (defaultFolder !== settings.defaultFolder) {
      await updateSettings({ defaultFolder });
    }
  };

  return (
    <div className="flex-1 bg-content overflow-y-auto">
      <div className="max-w-2xl mx-auto p-8">
        <h2 className="text-2xl font-bold text-text mb-1">Settings</h2>
        <p className="text-sm text-text-secondary mb-8">
          Configure DocOff to your liking
        </p>

        {/* Documents Directory */}
        <section className="mb-8">
          <h3 className="text-sm font-semibold text-text-secondary uppercase tracking-wider mb-3">
            Storage
          </h3>
          <div className="space-y-3">
            <SettingsRow
              icon={<FolderOpen size={18} />}
              label="Documents Folder"
              description="Where your markdown files are stored"
            >
              <button
                onClick={pickDocumentsDir}
                className="flex items-center gap-2 text-sm bg-surface-alt hover:bg-hover-bg border border-border rounded-lg px-3 py-2 text-text transition-colors"
              >
                <span className="truncate max-w-[240px]">
                  {settings.documentsDir}
                </span>
                <ChevronRight size={14} className="text-text-muted shrink-0" />
              </button>
            </SettingsRow>

            <SettingsRow
              icon={<Image size={18} />}
              label="Assets Folder"
              description="Local storage for images and attachments"
            >
              <button
                onClick={pickAssetsDir}
                className="flex items-center gap-2 text-sm bg-surface-alt hover:bg-hover-bg border border-border rounded-lg px-3 py-2 text-text transition-colors"
              >
                <span className="truncate max-w-[240px]">
                  {settings.assetsDir}
                </span>
                <ChevronRight size={14} className="text-text-muted shrink-0" />
              </button>
            </SettingsRow>

            <SettingsRow
              icon={<FolderOpen size={18} />}
              label="Default Folder"
              description="New documents are created in this folder"
            >
              <input
                type="text"
                value={defaultFolder}
                onChange={(e) => setDefaultFolder(e.target.value)}
                onBlur={handleDefaultFolderBlur}
                className="text-sm bg-input-bg border border-border rounded-lg px-3 py-2 text-text outline-none focus:ring-1 focus:ring-accent w-48"
              />
            </SettingsRow>
          </div>
        </section>

        {/* Appearance */}
        <section className="mb-8">
          <h3 className="text-sm font-semibold text-text-secondary uppercase tracking-wider mb-3">
            Appearance
          </h3>
          <div className="flex gap-3">
            <ThemeButton
              icon={<Monitor size={20} />}
              label="System"
              active={settings.theme === "system"}
              onClick={() => setTheme("system")}
            />
            <ThemeButton
              icon={<Sun size={20} />}
              label="Light"
              active={settings.theme === "light"}
              onClick={() => setTheme("light")}
            />
            <ThemeButton
              icon={<Moon size={20} />}
              label="Dark"
              active={settings.theme === "dark"}
              onClick={() => setTheme("dark")}
            />
          </div>
        </section>

        {/* About */}
        <section>
          <h3 className="text-sm font-semibold text-text-secondary uppercase tracking-wider mb-3">
            About
          </h3>
          <div className="bg-surface border border-border rounded-lg p-4">
            <p className="text-text font-semibold">DocOff</p>
            <p className="text-xs text-text-secondary mt-1">
              Version 0.1.0 &middot; Local-first markdown document manager
            </p>
            <p className="text-xs text-text-muted mt-2">
              Documents, settings, and assets are stored locally on your machine.
              No cloud, no accounts.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function SettingsRow({
  icon,
  label,
  description,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between bg-surface border border-border rounded-lg p-4">
      <div className="flex items-center gap-3">
        <div className="text-text-muted">{icon}</div>
        <div>
          <p className="text-sm font-medium text-text">{label}</p>
          <p className="text-xs text-text-muted">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function ThemeButton({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 flex flex-col items-center gap-2 p-4 rounded-lg border transition-all ${
        active
          ? "border-accent bg-accent/10 text-accent"
          : "border-border bg-surface text-text-secondary hover:bg-hover-bg"
      }`}
    >
      {icon}
      <span className="text-sm font-medium">{label}</span>
    </button>
  );
}
