const COLOURS = ["#ffc21a", "#ff4a26", "#12a150", "#ff9ed2", "#5cc8ff", "#ffffff"];

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A handful of coloured grain thrown into the air from a point on the screen. */
export function burst(x: number, y: number, count = 34) {
  if (calm()) return;
  for (let i = 0; i < count; i++) {
    const grain = document.createElement("i");
    const size = 9 + Math.random() * 9;
    Object.assign(grain.style, {
      position: "fixed", left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size * 0.58}px`,
      borderRadius: "50%", background: COLOURS[i % COLOURS.length], pointerEvents: "none", zIndex: "90",
    });
    document.body.append(grain);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const throwing = 90 + Math.random() * 190;
    const [dx, dy, turn] = [Math.cos(angle) * throwing, Math.sin(angle) * throwing, Math.random() * 900 - 450];
    grain.animate(
      [
        { transform: "translate(-50%,-50%) rotate(0deg)", easing: "cubic-bezier(.15,.7,.4,1)" },
        { transform: `translate(${dx}px,${dy}px) rotate(${turn / 2}deg)`, offset: 0.45, easing: "cubic-bezier(.6,0,.9,.6)" },
        { transform: `translate(${dx * 1.35}px,${dy + 420}px) rotate(${turn}deg)`, opacity: 0.6 },
      ],
      { duration: 1100 + Math.random() * 500 },
    ).onfinish = () => grain.remove();
  }
}

export function burstFrom(element: Element | null) {
  const box = element?.getBoundingClientRect();
  if (box) burst(box.left + box.width / 2, box.top + box.height / 2);
}
