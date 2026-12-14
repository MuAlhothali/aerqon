"use client";
import { useState } from "react";
import type { PrototypeProjection } from "../application/prototype-workflow";
import { translate } from "./i18n";
import { usePreferences } from "./preferences";
import { ProductConsole } from "./product-console";
import { pick, WorkspaceProfileProvider, type WorkspaceProfile } from "./workspace-profile";

export interface Workspace { profile: WorkspaceProfile; model: PrototypeProjection; }

// Hosts several synthetic workspaces. Each workspace keeps its own projection;
// switching remounts the console so no view state leaks between assessments.
export function WorkspaceConsole({ workspaces }: { workspaces: readonly Workspace[] }) {
  const { language } = usePreferences();
  const [activeId, setActiveId] = useState(workspaces[0].profile.id);
  const active = workspaces.find((item) => item.profile.id === activeId) ?? workspaces[0];
  const switcher = <label className="workspace-card workspace-switcher">
    <span className="workspace-avatar" aria-hidden="true">{active.profile.initial}</span>
    <span className="workspace-switcher-text"><span className="sr-only">{translate(language, "workspaceSwitch")}</span>
      <select aria-label={translate(language, "workspaceSwitch")} value={active.profile.id} onChange={(event) => setActiveId(event.target.value)}>
        {workspaces.map((item) => <option key={item.profile.id} value={item.profile.id}>{pick(item.profile.name, language)}</option>)}
      </select>
      <span>{pick(active.profile.kind, language)}</span>
    </span>
  </label>;
  return <WorkspaceProfileProvider value={active.profile}>
    <ProductConsole key={active.profile.id} model={active.model} switcher={workspaces.length > 1 ? switcher : undefined} />
  </WorkspaceProfileProvider>;
}
