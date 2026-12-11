import { useRemoteActions } from "../react/use-remote-actions.ts";

/** Arrow pad, OK, navigation buttons and the keyboard hint. */
export function RemotePad() {
  const { actions, input } = useRemoteActions();
  return (
    <section className="card">
      <div className="pad">
        <span></span><button data-input="Up" title="Arrow up" onClick={input("Up")}>▲</button><span></span>
        <button data-input="Left" title="Arrow left" onClick={input("Left")}>◀</button>
        <button data-input="Select" className="ok" title="Enter" onClick={input("Select")}>OK</button>
        <button data-input="Right" title="Arrow right" onClick={input("Right")}>▶</button>
        <span></span><button data-input="Down" title="Arrow down" onClick={input("Down")}>▼</button><span></span>
      </div>
      <div className="extra">
        <button data-input="Back" title="Backspace / Esc" onClick={input("Back")}>Back</button>
        <button data-input="Home" title="H" onClick={input("Home")}>Home</button>
        <button data-input="Info" title="I" onClick={input("Info")}>Info</button>
        <button data-input="ContextMenu" title="C" onClick={input("ContextMenu")}>Menu</button>
      </div>
      <div className="extra" style={{ gridTemplateColumns: "repeat(2,1fr)" }}>
        <button data-input="ShowOSD" title="O" onClick={input("ShowOSD")}>On-screen menu</button>
        <button data-act="fullscreen" title="F" onClick={actions.fullscreen}>Toggle fullscreen</button>
      </div>
      <div className="hint">Keyboard: <kbd>←↑→↓</kbd> <kbd>Enter</kbd> <kbd>Esc</kbd> <kbd>Space</kbd> <kbd>X</kbd> <kbd>+</kbd>/<kbd>−</kbd> <kbd>M</kbd> <kbd>H</kbd> <kbd>I</kbd> <kbd>C</kbd> <kbd>O</kbd></div>
    </section>
  );
}
