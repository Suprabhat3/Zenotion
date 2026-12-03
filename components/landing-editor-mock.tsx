"use client";

import { useMemo, useState, type ReactNode } from "react";
import { CheckSquare, RotateCcw, Sparkles, X } from "lucide-react";

const INITIAL_MARKDOWN = `# API design notes

## Endpoints
- \`POST /notes\` — create
- \`GET /notes/:id\` — fetch

## Open questions
- [ ] Pagination strategy
- [ ] Auth middleware scope`;

type AiAction = "summarize" | "tasks" | null;

function renderInlineCode(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={index}
          className="landing-preview-code rounded px-1.5 py-0.5 font-mono text-xs"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

export function LandingEditorMock() {
  const [markdown, setMarkdown] = useState<string>(INITIAL_MARKDOWN);
  const [aiAction, setAiAction] = useState<AiAction>(null);

  const lines = useMemo(() => markdown.split("\n"), [markdown]);

  const toggleCheckbox = (lineIndex: number) => {
    setMarkdown((prev) => {
      const nextLines = prev.split("\n");
      const currentLine = nextLines[lineIndex];
      if (currentLine === undefined) return prev;

      if (/^(\s*)-\s+\[\s\]/.test(currentLine)) {
        nextLines[lineIndex] = currentLine.replace(/^(\s*)-\s+\[\s\]/, "$1- [x]");
      } else if (/^(\s*)-\s+\[[xX]\]/.test(currentLine)) {
        nextLines[lineIndex] = currentLine.replace(/^(\s*)-\s+\[[xX]\]/, "$1- [ ]");
      }

      return nextLines.join("\n");
    });
  };

  const openTasks = useMemo(
    () =>
      lines
        .filter((line) => /^-\s+\[\s\]/.test(line.trim()))
        .map((line) => line.trim().replace(/^-\s+\[\s\]\s*/, "")),
    [lines]
  );

  const isModified = markdown !== INITIAL_MARKDOWN;

  return (
    <div className="landing-editor-mock overflow-hidden rounded-xl bg-card">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
          <span className="ml-2 font-mono text-xs text-muted-foreground">
            api-design.md
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isModified ? (
            <button
              type="button"
              onClick={() => {
                setMarkdown(INITIAL_MARKDOWN);
                setAiAction(null);
              }}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground"
              title="Reset sample note"
            >
              <RotateCcw className="h-3 w-3" aria-hidden />
              <span>Reset</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() =>
              setAiAction((prev) => (prev === "summarize" ? null : "summarize"))
            }
            aria-pressed={aiAction === "summarize"}
            className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <Sparkles className="h-3 w-3 text-primary" aria-hidden />
            <span>Summarize</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setAiAction((prev) => (prev === "tasks" ? null : "tasks"))
            }
            aria-pressed={aiAction === "tasks"}
            className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <CheckSquare className="h-3 w-3 text-primary" aria-hidden />
            <span>Extract tasks</span>
          </button>
        </div>
      </div>

      {/* AI Output Drawer */}
      {aiAction !== null ? (
        <div className="flex items-start justify-between gap-3 border-b border-border/60 bg-primary/5 px-4 py-2.5 text-left text-xs">
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
              <span>
                {aiAction === "summarize"
                  ? "AI Summary (bounded to note)"
                  : `Open Action Items (${openTasks.length})`}
              </span>
            </p>
            {aiAction === "summarize" ? (
              <p className="text-muted-foreground">
                Defines core REST endpoints for note creation and retrieval, with{" "}
                {openTasks.length} pending architecture decision
                {openTasks.length === 1 ? "" : "s"}.
              </p>
            ) : openTasks.length > 0 ? (
              <ul className="list-disc pl-4 text-muted-foreground">
                {openTasks.map((task, idx) => (
                  <li key={`${task}-${idx}`}>{task}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">
                All tasks in this note are completed.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setAiAction(null)}
            aria-label="Close AI preview"
            className="rounded p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      ) : null}

      {/* Split-Pane Editor & Live Preview */}
      <div className="grid divide-y divide-border/60 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="flex flex-col">
          <label htmlFor="landing-hero-markdown-editor" className="sr-only">
            Try editing Markdown
          </label>
          <textarea
            id="landing-hero-markdown-editor"
            value={markdown}
            onChange={(event) => setMarkdown(event.target.value)}
            spellCheck={false}
            rows={10}
            className="landing-editor-source h-full min-h-[220px] w-full resize-none bg-transparent p-4 text-left font-mono text-xs leading-relaxed text-foreground focus:outline-none sm:text-sm"
          />
        </div>

        <div className="landing-editor-preview min-h-[220px] p-4 text-left text-sm">
          {lines.map((line, index) => {
            const trimmed = line.trim();

            if (!trimmed) {
              return <div key={index} className="h-2.5" aria-hidden />;
            }

            if (trimmed.startsWith("# ")) {
              return (
                <p
                  key={index}
                  className="landing-preview-h1 mb-2.5 text-base font-bold"
                >
                  {renderInlineCode(trimmed.slice(2))}
                </p>
              );
            }

            if (trimmed.startsWith("## ")) {
              return (
                <p
                  key={index}
                  className="landing-preview-h2 mb-1 mt-2 text-xs font-semibold uppercase tracking-wide"
                >
                  {renderInlineCode(trimmed.slice(3))}
                </p>
              );
            }

            const uncheckedMatch = trimmed.match(/^-\s+\[\s\]\s*(.*)$/);
            if (uncheckedMatch) {
              return (
                <label
                  key={index}
                  className="landing-preview-task flex cursor-pointer items-center gap-2 py-0.5 text-muted-foreground transition hover:text-foreground"
                >
                  <input
                    type="checkbox"
                    checked={false}
                    onChange={() => toggleCheckbox(index)}
                    className="h-3.5 w-3.5 rounded border-border accent-primary"
                  />
                  <span>{renderInlineCode(uncheckedMatch[1] ?? "")}</span>
                </label>
              );
            }

            const checkedMatch = trimmed.match(/^-\s+\[[xX]\]\s*(.*)$/);
            if (checkedMatch) {
              return (
                <label
                  key={index}
                  className="landing-preview-task flex cursor-pointer items-center gap-2 py-0.5 text-muted-foreground/70 line-through transition hover:text-foreground"
                >
                  <input
                    type="checkbox"
                    checked={true}
                    onChange={() => toggleCheckbox(index)}
                    className="h-3.5 w-3.5 rounded border-border accent-primary"
                  />
                  <span>{renderInlineCode(checkedMatch[1] ?? "")}</span>
                </label>
              );
            }

            if (trimmed.startsWith("- ")) {
              return (
                <div
                  key={index}
                  className="flex items-start gap-2 py-0.5 pl-1 text-muted-foreground"
                >
                  <span aria-hidden className="select-none">
                    •
                  </span>
                  <span>{renderInlineCode(trimmed.slice(2))}</span>
                </div>
              );
            }

            return (
              <p key={index} className="py-0.5 text-muted-foreground">
                {renderInlineCode(line)}
              </p>
            );
          })}
        </div>
      </div>
    </div>
  );
}
