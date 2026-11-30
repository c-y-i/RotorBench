import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/*
 * A drum of plates seen from inside the cylinder: the face in front sits
 * flat, its neighbours curve toward the viewer. Drag, wheel, arrow keys,
 * the step buttons, and focus all turn the drum; release springs to the
 * nearest face. Narrow screens and reduced motion get a flat list with the
 * same buttons in the same order, so nothing is reachable only by motion.
 */
const DESKTOP_QUERY = "(min-width: 901px)";
const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
const VISIBLE_ARC_DEG = 62;

function useMediaQuery(query) {
  const read = () => (
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query).matches
      : false
  );
  const [matches, setMatches] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener?.("change", update);
    return () => list.removeEventListener?.("change", update);
  }, [query]);
  return matches;
}

function wrapOffset(offset, count) {
  if (!count) return 0;
  let value = ((offset % count) + count) % count;
  if (value > count / 2) value -= count;
  return value;
}

export default function CylinderCarousel({
  items,
  getKey,
  renderItem,
  label,
  id,
  className = "",
  faceWidth = 340,
  onActiveChange,
  previousLabel = "Previous",
  nextLabel = "Next",
}) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const reducedMotion = useMediaQuery(REDUCED_QUERY);
  const curved = isDesktop && !reducedMotion && items.length > 2;
  const count = items.length;

  const viewportRef = useRef(null);
  const faceRefs = useRef([]);
  const position = useRef(0);
  const target = useRef(0);
  const frame = useRef(0);
  const drag = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const step = 360 / Math.max(count, 1);
  const radius = Math.max(
    faceWidth * 1.4,
    (count * (faceWidth + 28)) / (2 * Math.PI),
  );

  const paint = useCallback(() => {
    faceRefs.current.forEach((node, index) => {
      if (!node) return;
      const offset = wrapOffset(index - position.current, count);
      const angle = offset * step;
      const distance = Math.abs(angle);
      const visible = distance <= VISIBLE_ARC_DEG;
      node.style.setProperty("--face-angle", `${angle}deg`);
      node.style.setProperty(
        "--face-opacity",
        visible ? String(Math.max(0, 1 - (distance / VISIBLE_ARC_DEG) ** 2 * 0.82)) : "0",
      );
      node.dataset.front = Math.abs(offset) < 0.5 ? "true" : "false";
      node.style.pointerEvents = visible ? "" : "none";
    });
    const nearest = ((Math.round(position.current) % count) + count) % count;
    setActiveIndex((current) => (current === nearest ? current : nearest));
  }, [count, step]);

  const animate = useCallback(() => {
    cancelAnimationFrame(frame.current);
    const tick = () => {
      const delta = target.current - position.current;
      if (Math.abs(delta) < 0.001) {
        position.current = target.current;
        paint();
        return;
      }
      // Critically damped approach: quick start, soft landing, no overshoot.
      position.current += delta * 0.16;
      paint();
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [paint]);

  const goTo = useCallback((next, { instant = false } = {}) => {
    target.current = next;
    if (instant || !curved) {
      position.current = next;
      paint();
      return;
    }
    animate();
  }, [animate, curved, paint]);

  useLayoutEffect(() => {
    faceRefs.current.length = count;
    const clamped = Math.min(Math.max(Math.round(target.current), 0), Math.max(count - 1, 0));
    goTo(clamped, { instant: true });
  }, [count, goTo]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    onActiveChange?.(items[activeIndex] ?? null, activeIndex);
  }, [activeIndex, items, onActiveChange]);

  const nudge = (direction) => goTo(Math.round(target.current) + direction);

  const handleKeyDown = (event) => {
    if (!curved) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      const next = Math.round(target.current) + direction;
      goTo(next);
      const index = ((next % count) + count) % count;
      faceRefs.current[index]?.querySelector("button, a, [tabindex]")?.focus({ preventScroll: true });
    }
  };

  const handleFocus = (event) => {
    if (!curved) return;
    const index = faceRefs.current.findIndex((node) => node?.contains(event.target));
    if (index < 0) return;
    const current = Math.round(target.current);
    goTo(current + wrapOffset(index - current, count));
  };

  const handlePointerDown = (event) => {
    if (!curved || event.button !== 0) return;
    drag.current = {
      x: event.clientX,
      start: position.current,
      moved: false,
      pointerId: event.pointerId,
    };
  };

  const handlePointerMove = (event) => {
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.x;
    if (!state.moved && Math.abs(dx) > 6) {
      state.moved = true;
      viewportRef.current?.setPointerCapture?.(state.pointerId);
    }
    if (!state.moved) return;
    cancelAnimationFrame(frame.current);
    position.current = state.start - dx / (faceWidth + 28);
    target.current = position.current;
    paint();
  };

  const handlePointerUp = () => {
    const state = drag.current;
    drag.current = null;
    if (!state?.moved) return;
    viewportRef.current?.releasePointerCapture?.(state.pointerId);
    goTo(Math.round(position.current));
  };

  const handleClickCapture = (event) => {
    // A drag that ends over a plate must not also open it.
    if (viewportRef.current?.dataset.dragged === "true") {
      event.preventDefault();
      event.stopPropagation();
    }
    if (viewportRef.current) viewportRef.current.dataset.dragged = "false";
  };

  useEffect(() => {
    const node = viewportRef.current;
    if (!node || !curved) return undefined;
    let wheelRest = 0;
    const onWheel = (event) => {
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (!horizontal && !event.shiftKey) return;
      event.preventDefault();
      const delta = horizontal ? event.deltaX : event.deltaY;
      position.current += delta / (faceWidth * 1.6);
      target.current = position.current;
      paint();
      window.clearTimeout(wheelRest);
      wheelRest = window.setTimeout(() => goTo(Math.round(position.current)), 120);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      node.removeEventListener("wheel", onWheel);
      window.clearTimeout(wheelRest);
    };
  }, [curved, faceWidth, goTo, paint]);

  return (
    <div
      className={`cylinder ${curved ? "is-curved" : "is-flat"} ${className}`}
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
    >
      <div
        ref={viewportRef}
        className="cylinder-viewport"
        style={{ "--face-width": `${faceWidth}px`, "--radius": `${radius}px` }}
        onKeyDown={handleKeyDown}
        onFocus={handleFocus}
        onPointerDown={handlePointerDown}
        onPointerMove={(event) => {
          handlePointerMove(event);
          if (drag.current?.moved && viewportRef.current) {
            viewportRef.current.dataset.dragged = "true";
          }
        }}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClickCapture={handleClickCapture}
      >
        <div id={id} className="cylinder-ring">
          {items.map((item, index) => (
            <div
              key={getKey(item)}
              ref={(node) => { faceRefs.current[index] = node; }}
              className="cylinder-face"
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${count}`}
            >
              {renderItem(item, index)}
            </div>
          ))}
        </div>
      </div>
      {curved && (
        <div className="cylinder-controls">
          <button type="button" aria-label={previousLabel} onClick={() => nudge(-1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span className="cylinder-count" aria-live="polite">
            <strong>{String(activeIndex + 1).padStart(2, "0")}</strong>
            <span>/{String(count).padStart(2, "0")}</span>
          </span>
          <button type="button" aria-label={nextLabel} onClick={() => nudge(1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
