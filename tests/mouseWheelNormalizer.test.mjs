import assert from "node:assert/strict";
import test from "node:test";
import { installMouseWheelNormalizer } from "../src/features/terminal/mouseWheelNormalizer.ts";

class Wheel extends Event {
  static DOM_DELTA_PIXEL = 0;
  static DOM_DELTA_LINE = 1;
  static DOM_DELTA_PAGE = 2;

  constructor(type, options = {}) {
    super(type, options);
    const { bubbles, cancelable, ...wheelOptions } = options;
    Object.assign(this, { deltaMode: 0, deltaY: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...wheelOptions });
  }
}
globalThis.WheelEvent = Wheel;

function fixture() {
  const element = new EventTarget();
  element.querySelector = () => ({ getBoundingClientRect: () => ({ height: 480 }) });
  const scrolled = [];
  const terminal = {
    rows: 24,
    modes: { mouseTrackingMode: "any" },
    buffer: { active: { type: "normal" } },
    options: { scrollback: 1000 },
    scrollLines: (lines) => scrolled.push(lines)
  };
  const guard = installMouseWheelNormalizer(element, terminal);
  const forwarded = [];
  element.addEventListener("wheel", (event) => forwarded.push(event));
  const wheel = (deltaY, deltaMode = 1, options = {}) => element.dispatchEvent(new Wheel("wheel", { cancelable: true, deltaY, deltaMode, clientX: 10, clientY: 20, ...options }));
  return { terminal, guard, forwarded, scrolled, wheel };
}

test("mouse reports preserve multiple lines and coordinates in either direction", () => {
  const f = fixture();
  f.wheel(3);
  assert.equal(f.forwarded.length, 3);
  assert.ok(f.forwarded.every((event) => event.deltaY === 1 && event.clientX === 10 && event.clientY === 20));
  f.wheel(-2);
  assert.deepEqual(f.forwarded.map((event) => event.deltaY), [1, 1, 1, -1, -1]);
});

test("touchpad fractions accumulate and reverse direction without stale movement", () => {
  const f = fixture();
  f.wheel(8, 0); f.wheel(8, 0);
  assert.equal(f.forwarded.length, 0);
  f.wheel(8, 0);
  assert.equal(f.forwarded.length, 1);
  f.wheel(-16, 0);
  assert.equal(f.forwarded.length, 1);
  f.wheel(-4, 0);
  assert.equal(f.forwarded.length, 2);
});

test("local scrollback moves buffer lines directly for line, pixel and page deltas", () => {
  const f = fixture();
  f.terminal.modes.mouseTrackingMode = "none";
  assert.equal(f.wheel(200), false);
  f.wheel(-6, 0);
  f.wheel(-14, 0);
  f.wheel(1, 2);
  assert.deepEqual(f.scrolled, [200, -1, 24]);
  assert.deepEqual(f.forwarded, []);
});

test("alternate-screen, zero-scrollback and modified wheel gestures reach xterm", () => {
  const f = fixture();
  f.terminal.modes.mouseTrackingMode = "none";
  f.terminal.buffer.active.type = "alternate";
  f.wheel(3);
  f.terminal.buffer.active.type = "normal";
  f.terminal.options.scrollback = 0;
  f.wheel(3);
  f.terminal.options.scrollback = 1000;
  for (const modifier of ["shiftKey", "ctrlKey", "metaKey"]) f.wheel(3, 1, { [modifier]: true });
  f.terminal.modes.mouseTrackingMode = "any";
  for (const modifier of ["shiftKey", "ctrlKey", "metaKey"]) f.wheel(3, 1, { [modifier]: true });
  assert.equal(f.forwarded.length, 8);
  assert.deepEqual(f.scrolled, []);
  f.guard.dispose();
  f.wheel(3);
  assert.equal(f.forwarded.length, 9);
});

test("local and reporting gestures accumulate fractions independently", () => {
  const f = fixture();
  f.terminal.modes.mouseTrackingMode = "none";
  f.wheel(15, 0);
  f.terminal.modes.mouseTrackingMode = "any";
  f.wheel(5, 0);
  assert.deepEqual(f.forwarded, []);
  f.terminal.modes.mouseTrackingMode = "none";
  f.wheel(15, 0);
  assert.deepEqual(f.scrolled, []);
  f.wheel(5, 0);
  assert.deepEqual(f.scrolled, [1]);
});

test("very large gestures have a bounded report count", () => {
  const f = fixture();
  f.wheel(10000);
  assert.equal(f.forwarded.length, 32);
});
