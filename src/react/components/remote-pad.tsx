import common from "../../styles/common.module.css";
import { useRemoteActions } from "../hooks/use-remote-actions.ts";
import styles from "./remote-pad.module.css";

/** Arrow pad, OK, navigation buttons and the keyboard hint. */
export function RemotePad() {
  const { actions, input } = useRemoteActions();
  return (
    <section className={common.card}>
      <div className={styles.pad}>
        <span></span>
        <button
          type="button"
          data-input="Up"
          title="Arrow up"
          onClick={input("Up")}
        >
          ▲
        </button>
        <span></span>
        <button
          type="button"
          data-input="Left"
          title="Arrow left"
          onClick={input("Left")}
        >
          ◀
        </button>
        <button
          type="button"
          data-input="Select"
          className={styles.ok}
          title="Enter"
          onClick={input("Select")}
        >
          OK
        </button>
        <button
          type="button"
          data-input="Right"
          title="Arrow right"
          onClick={input("Right")}
        >
          ▶
        </button>
        <span></span>
        <button
          type="button"
          data-input="Down"
          title="Arrow down"
          onClick={input("Down")}
        >
          ▼
        </button>
        <span></span>
      </div>
      <div className={styles.extra}>
        <button
          type="button"
          data-input="Back"
          title="Backspace / Esc"
          onClick={input("Back")}
        >
          Back
        </button>
        <button
          type="button"
          data-input="Home"
          title="H"
          onClick={input("Home")}
        >
          Home
        </button>
        <button
          type="button"
          data-input="Info"
          title="I"
          onClick={input("Info")}
        >
          Info
        </button>
        <button
          type="button"
          data-input="ContextMenu"
          title="C"
          onClick={input("ContextMenu")}
        >
          Menu
        </button>
      </div>
      <div className={`${styles.extra} ${styles.two}`}>
        <button
          type="button"
          data-input="ShowOSD"
          title="O"
          onClick={input("ShowOSD")}
        >
          On-screen menu
        </button>
        <button
          type="button"
          data-act="fullscreen"
          title="F"
          onClick={actions.fullscreen}
        >
          Toggle fullscreen
        </button>
      </div>
      <div className={`${common.hint} ${styles.keyboard}`}>
        Keyboard: <kbd>←↑→↓</kbd> <kbd>Enter</kbd> <kbd>Esc</kbd>{" "}
        <kbd>Space</kbd> <kbd>X</kbd> <kbd>+</kbd>/<kbd>−</kbd> <kbd>M</kbd>{" "}
        <kbd>H</kbd> <kbd>I</kbd> <kbd>C</kbd> <kbd>O</kbd>
      </div>
    </section>
  );
}
