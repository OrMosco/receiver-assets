import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export function useStickToBottom(started: boolean, messages: unknown, status: string, error: unknown) {
  const end = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const scrollToEnd = useCallback((smooth = false) => {
    follow.current = true;
    const animate = smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    end.current?.scrollIntoView({ block: "end", behavior: animate ? "smooth" : "instant" });
  }, []);

  useEffect(() => {
    if (!started) return;
    function onScroll() {
      if (!end.current) return;
      follow.current = end.current.getBoundingClientRect().bottom <= window.innerHeight + 240;
      setAtBottom(follow.current);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [started]);

  useLayoutEffect(() => {
    if (started && follow.current) scrollToEnd();
  }, [started, messages, status, error, scrollToEnd]);
  return { end, atBottom, scrollToEnd };
}
