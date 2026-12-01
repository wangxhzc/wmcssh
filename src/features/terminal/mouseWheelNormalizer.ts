import type { Terminal } from "@xterm/xterm";

export function installMouseWheelNormalizer(element: HTMLElement, terminal: Terminal) {
  let dispatching = false;
  let previousMode: "local" | "report" | undefined;
  let remainder = 0;
  const handleWheel = (event: WheelEvent) => {
    if (dispatching) return;
    const local = terminal.modes.mouseTrackingMode === "none";
    const deltaMode = event.deltaMode;
    if (event.shiftKey || event.ctrlKey || event.metaKey || !event.deltaY ||
        (local && (terminal.buffer.active.type !== "normal" || terminal.options.scrollback === 0))) {
      remainder = 0;
      previousMode = undefined;
      return;
    }
    const mode = local ? "local" : "report";
    if (previousMode !== mode) {
      remainder = 0;
      previousMode = mode;
    }
    let lines = event.deltaY;
    if (deltaMode === WheelEvent.DOM_DELTA_PIXEL) {
      const screen = element.querySelector(".xterm-screen");
      const rowHeight = (screen?.getBoundingClientRect().height ?? 0) / terminal.rows;
      if (rowHeight <= 0) return;
      lines /= rowHeight;
    } else if (deltaMode === WheelEvent.DOM_DELTA_PAGE) {
      lines *= terminal.rows;
    }
    if (event.altKey && terminal.options.fastScrollModifier === "alt") lines *= terminal.options.fastScrollSensitivity ?? 5;
    lines *= terminal.options.scrollSensitivity ?? 1;
    if (Math.sign(lines) !== Math.sign(remainder)) remainder = 0;
    remainder += lines;
    const wholeLines = Math.trunc(remainder);
    remainder %= 1;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (local) {
      // Scroll the buffer directly even when the DOM viewport is already at its pixel limit.
      if (wholeLines) terminal.scrollLines(wholeLines);
      return;
    }
    // xterm 5.5 emits one mouse report per DOM event, ignoring its line count.
    const count = Math.min(32, Math.abs(wholeLines));
    const direction = Math.sign(wholeLines);
    dispatching = true;
    try {
      for (let index = 0; index < count; index++) {
        event.target?.dispatchEvent(new WheelEvent("wheel", {
          bubbles: true, cancelable: true, deltaMode: 1, deltaY: direction,
          clientX: event.clientX, clientY: event.clientY,
          screenX: event.screenX, screenY: event.screenY,
          button: event.button, buttons: event.buttons, altKey: event.altKey
        }));
      }
    } finally {
      dispatching = false;
    }
  };
  element.addEventListener("wheel", handleWheel, { capture: true, passive: false });
  return { dispose: () => element.removeEventListener("wheel", handleWheel, { capture: true }) };
}
