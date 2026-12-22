import { createRoot } from "react-dom/client";
import type { App } from "../app.ts";
import { RemoteApp } from "./components/remote-app.tsx";
import { ModelsProvider } from "./hooks/models-context.tsx";

/** Renders the remote into the element. The only way from the rest of the code into React. */
export function render(app: App, element: HTMLElement): void {
  createRoot(element).render(
    <ModelsProvider app={app}>
      <RemoteApp />
    </ModelsProvider>,
  );
}
