import { useModels } from "../react/models-context.tsx";
import { useModel } from "../react/use-model.ts";

/** The message line at the bottom (errors and notices from the Toast model). */
export function ToastLine() {
  const { toast } = useModels();
  useModel(toast);
  return <div id="toast">{toast.message}</div>;
}
