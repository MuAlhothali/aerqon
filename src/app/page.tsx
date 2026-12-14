import { buildMeridianDemo } from "../demo/meridian-demo";
import { buildProductDemo } from "../demo/product-demo";
import { WorkspaceConsole } from "../presentation/workspace-console";
import { meridianProfile, northstarProfile } from "../presentation/workspace-profile";

export default function Home() {
  return <WorkspaceConsole workspaces={[
    { profile: northstarProfile, model: buildProductDemo() },
    { profile: meridianProfile, model: buildMeridianDemo() },
  ]} />;
}
