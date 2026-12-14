import { buildJusoorDemo } from "../demo/jusoor-demo";
import { buildProductDemo } from "../demo/product-demo";
import { WorkspaceConsole } from "../presentation/workspace-console";
import { jusoorProfile, northstarProfile } from "../presentation/workspace-profile";

export default function Home() {
  return <WorkspaceConsole workspaces={[
    { profile: northstarProfile, model: buildProductDemo() },
    { profile: jusoorProfile, model: buildJusoorDemo() },
  ]} />;
}
