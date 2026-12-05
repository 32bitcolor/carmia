import "@fontsource-variable/inter";
import "@courseforge/story/render/story.css";
import { createRoot } from "react-dom/client";
import project from "virtual:sf-project";
import { Player } from "@courseforge/story/render";

document.title = project.title;
const params = new URLSearchParams(location.search);
createRoot(document.getElementById("root")!).render(<Player project={project} startSlide={params.get("slide") ?? undefined} storageKey={params.has("noresume") ? null : undefined} />);
