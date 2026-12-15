import { useEffect, useRef, useState } from 'react';

/** Counts from 0 up to `to` once it scrolls into view. Shows the final number straight away if the visitor prefers less motion. */
export default function CountUp({ to, duration = 1600 }) {
  const ref = useRef(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) { setN(to); return undefined; }
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (t) => {
        const p = Math.min(1, (t - start) / duration);
        setN(to * (1 - (1 - p) ** 3));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to, duration]);
  const dp = Number.isInteger(to) ? 0 : 1;
  return <span ref={ref}>{n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })}</span>;
}
