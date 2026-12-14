import { flushSync } from "react-dom";

// Switching light / dark mode with an animation: the new theme spreads out in a
// circle from the button that was pressed (View Transitions API). Browsers
// without it get a short cross-fade; "reduce motion" switches straight away.
export function switchThemeAnimated(event, toggle) {
  const reduce = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  if (reduce) return toggle();

  // where the circle starts: the middle of the button (or the screen centre)
  const rect = event?.currentTarget?.getBoundingClientRect?.();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : 0;
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );

  if (typeof document.startViewTransition === "function") {
    const root = document.documentElement;
    root.classList.add("argus-theme-switching");
    const transition = document.startViewTransition(() => flushSync(toggle));
    transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${radius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 650,
            easing: "cubic-bezier(.4, 0, .2, 1)",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {});
    transition.finished.finally(() =>
      root.classList.remove("argus-theme-switching"),
    );
    return;
  }

  // fallback: fade the page out a little, switch, fade back in
  const app = document.getElementById("root") ?? document.body;
  app
    .animate([{ opacity: 1 }, { opacity: 0.35 }], {
      duration: 140,
      easing: "ease-in",
    })
    .finished.then(() => {
      flushSync(toggle);
      app.animate([{ opacity: 0.35 }, { opacity: 1 }], {
        duration: 260,
        easing: "ease-out",
      });
    });
}
