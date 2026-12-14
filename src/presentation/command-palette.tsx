"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FindingDetailProjection } from "../application/prototype-workflow";
import { findingTitle } from "./finding-detail";
import { translate, type Language, type MessageKey } from "./i18n";
import { ConsoleIcon, Technical } from "./primitives";

export const paletteViews = ["assessment", "findings", "actions", "evidence", "recheck", "reports", "coverage", "frameworks", "settings"] as const;
type PaletteView = typeof paletteViews[number];
interface Item { id: string; group: "pages" | "findings"; label: string; code?: string; icon: string; run: () => void; }

// Ctrl/Cmd + K opens the palette from anywhere in the console.
export function usePaletteHotkey(open: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); open(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
}

export function CommandPalette({ language, findings, onView, onFinding, onClose }: {
  language: Language; findings: readonly FindingDetailProjection[];
  onView: (view: PaletteView) => void; onFinding: (detail: FindingDetailProjection) => void; onClose: () => void;
}) {
  const t = (key: MessageKey) => translate(language, key);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current = document.activeElement;
    input.current?.focus();
    return () => { if (opener.current instanceof HTMLElement) opener.current.focus(); };
  }, []);
  const items = useMemo<Item[]>(() => {
    const all: Item[] = [
      ...paletteViews.map((view) => ({ id: "view-" + view, group: "pages" as const, label: translate(language, view), icon: view, run: () => onView(view) })),
      ...findings.map((detail) => ({ id: detail.finding.findingId, group: "findings" as const, label: findingTitle(detail, language),
        code: detail.finding.ruleId + " · " + detail.finding.resourceId, icon: "findings", run: () => onFinding(detail) })),
    ];
    const needle = query.trim().toLowerCase();
    return needle ? all.filter((item) => (item.label + " " + (item.code ?? "")).toLowerCase().includes(needle)) : all;
  }, [query, findings, language, onView, onFinding]);
  const selected = Math.min(active, Math.max(items.length - 1, 0));
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") { event.preventDefault(); onClose(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); setActive((selected + 1) % Math.max(items.length, 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((selected - 1 + items.length) % Math.max(items.length, 1)); }
    else if (event.key === "Enter" && items[selected]) { event.preventDefault(); items[selected].run(); onClose(); }
    else if (event.key === "Tab") event.preventDefault();
  }
  return <div className="palette-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="palette" role="dialog" aria-modal="true" aria-label={t("quickSearch")} onKeyDown={onKeyDown}>
      <input ref={input} className="palette-input" type="text" role="combobox" aria-expanded="true" aria-controls="palette-results"
        aria-activedescendant={items[selected] ? "palette-" + items[selected].id : undefined}
        placeholder={t("quickSearchHint")} aria-label={t("quickSearch")} value={query}
        onChange={(event) => { setQuery(event.target.value); setActive(0); }} />
      <ul id="palette-results" className="palette-results" role="listbox" aria-label={t("quickSearch")}>
        {!items.length && <li className="palette-empty">{t("noMatches")}</li>}
        {items.map((item, index) => <li key={item.id} id={"palette-" + item.id} role="option" aria-selected={index === selected}
          className={"palette-item" + (index === selected ? " is-active" : "")} data-group={item.group}
          onMouseEnter={() => setActive(index)} onMouseDown={(event) => { event.preventDefault(); item.run(); onClose(); }}>
          <ConsoleIcon name={item.icon} /><span className="palette-label">{item.label}</span>
          {item.code && <Technical>{item.code}</Technical>}
        </li>)}
      </ul>
      <p className="palette-footer" dir="ltr"><kbd>↑</kbd><kbd>↓</kbd> · <kbd>Enter</kbd> · <kbd>Esc</kbd></p>
    </div>
  </div>;
}
