import { useModels } from "../react/models-context.tsx";
import { useModel } from "../react/use-model.ts";
import styles from "./toast-line.module.css";

/** The message line at the bottom (errors and notices from the Toast model). */
export function ToastLine() {
  const { toast } = useModels();
  useModel(toast);
  return (
    <div id="toast" className={styles.toast}>
      {toast.message}
    </div>
  );
}
