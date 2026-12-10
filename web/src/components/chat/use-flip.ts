import { useLayoutEffect, useRef } from "react";

/** Capture the composer's actual position immediately before the first send. */
export function useFlip(started: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const previousTop = useRef<number | undefined>(undefined);

  function capture() {
    if (!started) previousTop.current = ref.current?.getBoundingClientRect().top;
  }

  useLayoutEffect(() => {
    const before = previousTop.current;
    previousTop.current = undefined;
    const element = ref.current;
    if (!element?.animate || before === undefined || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const delta = before - element.getBoundingClientRect().top;
    const animation = element.animate(
      [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
      { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    return () => animation.cancel();
  }, [started]);
  return { ref, capture };
}
