import { useEffect, useRef } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { X, Terminal as TerminalIcon } from "lucide-react";
import { useDocumentStore } from "../stores/documentStore";

export default function TerminalPanel() {
  const { showTerminal, terminalCwd, toggleTerminal } = useDocumentStore();

  if (!showTerminal) return null;

  return (
    <div className="border-t border-border bg-[#1c1c1e] flex flex-col" style={{ height: "280px" }}>
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#2c2c2e] border-b border-[#38383a]">
        <div className="flex items-center gap-2">
          <TerminalIcon size={13} className="text-[#a1a1a6]" />
          <span className="text-xs text-[#a1a1a6] font-medium">Terminal</span>
          <span className="text-xs text-[#636366] truncate max-w-[300px]">
            {terminalCwd}
          </span>
        </div>
        <button
          onClick={toggleTerminal}
          className="text-[#636366] hover:text-[#a1a1a6] p-0.5 transition-colors"
        >
          <X size={14} />
        </button>
      </div>
      {/* Terminal content */}
      <div className="flex-1 overflow-hidden">
        <TerminalInstance cwd={terminalCwd} />
      </div>
    </div>
  );
}

function TerminalInstance({ cwd }: { cwd: string }) {
  const termRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const terminalIdRef = useRef<string | null>(null);
  const unlistenRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!termRef.current) return;

    const term = new XTerm({
      cursorBlink: true,
      cursorStyle: "bar",
      theme: {
        background: "#1c1c1e",
        foreground: "#f5f5f7",
        cursor: "#f5f5f7",
        selectionBackground: "#3a3a5c",
        black: "#1c1c1e",
        red: "#ff453a",
        green: "#30d158",
        yellow: "#ffd60a",
        blue: "#0a84ff",
        magenta: "#bf5af2",
        cyan: "#64d2ff",
        white: "#f5f5f7",
        brightBlack: "#636366",
        brightRed: "#ff6961",
        brightGreen: "#4cd964",
        brightYellow: "#ffe066",
        brightBlue: "#409cff",
        brightMagenta: "#da8aff",
        brightCyan: "#70d7ff",
        brightWhite: "#ffffff",
      },
      fontFamily: '"SF Mono", "Fira Code", "Menlo", monospace',
      fontSize: 13,
      lineHeight: 1.2,
      scrollback: 5000,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(termRef.current);

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    requestAnimationFrame(() => {
      fitAddon.fit();
    });

    const setup = async () => {
      const { cols, rows } = term;

      const id = await invoke<string>("terminal_spawn", {
        cwd,
        cols,
        rows,
      });
      terminalIdRef.current = id;

      const unlisten = await listen<string>(
        `terminal-output-${id}`,
        (event) => {
          if (xtermRef.current) {
            xtermRef.current.write(event.payload);
          }
        }
      );
      unlistenRef.current = unlisten;

      term.onData((data) => {
        if (terminalIdRef.current) {
          invoke("terminal_write", { id: terminalIdRef.current, data }).catch(
            () => {}
          );
        }
      });

      term.onResize(({ cols, rows }) => {
        if (terminalIdRef.current) {
          invoke("terminal_resize", {
            id: terminalIdRef.current,
            cols,
            rows,
          }).catch(() => {});
        }
      });
    };

    setup().catch(console.error);

    const observer = new ResizeObserver(() => {
      if (fitAddonRef.current) {
        fitAddonRef.current.fit();
      }
    });
    if (termRef.current) {
      observer.observe(termRef.current);
    }

    // Synchronous cleanup — fire kill as fire-and-forget, dispose xterm immediately
    return () => {
      observer.disconnect();

      // Remove event listener
      if (unlistenRef.current) {
        unlistenRef.current();
        unlistenRef.current = null;
      }

      // Fire-and-forget kill to Rust (don't await — would block unmount)
      const id = terminalIdRef.current;
      if (id) {
        invoke("terminal_kill", { id }).catch(() => {});
        terminalIdRef.current = null;
      }

      // Dispose xterm immediately
      if (xtermRef.current) {
        xtermRef.current.dispose();
        xtermRef.current = null;
      }
      fitAddonRef.current = null;
    };
  }, [cwd]);

  return (
    <div
      ref={termRef}
      className="w-full h-full"
      style={{ padding: "4px 8px" }}
    />
  );
}
