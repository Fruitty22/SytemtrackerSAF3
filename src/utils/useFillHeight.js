import { useCallback, useEffect, useRef, useState } from "react";

// Height (px) that makes a box reach the bottom of the window: the window's
// height minus where the box starts on the page, minus whatever the page
// has below it (its bottom margin), so the page itself doesn't scroll.
// Re-measured when the window is resized and when the page above it changes
// size (stat boxes, filters wrapping). Only on screens at least `minWidth`
// wide (laptops / tablets); on phones it returns null so the page keeps its
// own fixed height - a full-screen table inside a scrolling page is awkward
// to scroll with a thumb.
//
//   const [ref, height] = useFillHeight();
//   <Box ref={ref} sx={{ height: height ? `${height}px` : "60vh" }}>
export function useFillHeight({ bottomGap = 8, min = 360, minWidth = 900 } = {}) {
  const ref = useRef(null);
  const [height, setHeight] = useState(null);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (window.innerWidth < minWidth) {
      setHeight(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return; // page is hidden right now
    const top = rect.top + window.scrollY; // where the box starts on the page
    // what the page has below the box (its own margin / padding), so the page
    // ends exactly at the bottom of the window and doesn't scroll
    const page = el.closest(".content") ?? document.body;
    const below = Math.max(0, Math.round(page.getBoundingClientRect().bottom - rect.bottom));
    setHeight(Math.max(min, Math.round(window.innerHeight - top - Math.max(below, bottomGap))));
  }, [bottomGap, min, minWidth]);

  useEffect(() => {
    // runs again each time a kept-alive page is shown, so it measures then
    measure();
    window.addEventListener("resize", measure);
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(() => measure()) : null;
    const parent = ref.current?.parentElement;
    if (watch && parent) watch.observe(parent);
    return () => {
      window.removeEventListener("resize", measure);
      watch?.disconnect();
    };
  }, [measure]);

  return [ref, height];
}

export default useFillHeight;
