/** Follows the pointer from a press until it lifts. Used for dragging and for resize handles. */
export function trackPointer(
  event: { clientX: number; clientY: number; preventDefault: () => void },
  cursor: string,
  onMove: (dx: number, dy: number, at: PointerEvent) => void,
  onEnd: (at: PointerEvent | null) => void,
) {
  event.preventDefault();
  const startX = event.clientX;
  const startY = event.clientY;
  const move = (at: PointerEvent) => onMove(at.clientX - startX, at.clientY - startY, at);
  const stop = (at: PointerEvent | null) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    onEnd(at);
  };
  const up = (at: PointerEvent) => stop(at);
  const cancel = () => stop(null);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  document.body.style.userSelect = "none";
  document.body.style.cursor = cursor;
}
