import common from "../../styles/common.module.css";
import styles from "./trademark-note.module.css";

/** The notice that Kodi's trademark policy asks for, at the end of the page. */
export function TrademarkNote() {
  return (
    <footer id="trademark" className={`${common.hint} ${styles.note}`}>
      An independent remote control for Kodi®. Kodi is a registered trademark of
      the XBMC Foundation, which is not affiliated with this app.
    </footer>
  );
}
