import { createContext, type ReactNode, useContext } from "react";
import type { App } from "../../app.ts";

const ModelsContext = createContext<App | null>(null);

/** Makes the App and its models available to every component below it (see useModels()). */
export function ModelsProvider({
  app,
  children,
}: {
  app: App;
  children: ReactNode;
}) {
  return <ModelsContext value={app}>{children}</ModelsContext>;
}

/** The App with all models: const { player, queue, toast } = useModels(); */
export function useModels(): App {
  const app = useContext(ModelsContext);
  if (!app)
    throw new Error("useModels() needs a <ModelsProvider> above the component");
  return app;
}
