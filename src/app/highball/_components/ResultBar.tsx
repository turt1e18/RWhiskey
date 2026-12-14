"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

/** 결과가 화면 아래에 있는 동안만 몇 잔인지 알려 주고, 누르면 그리로 내려간다. */
export default function ResultBar({ targetId, label }: { targetId: string; label: string }) {
  const reduce = useReducedMotion();
  const [below, setBelow] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    // 막대 높이만큼 아래쪽을 빼서, 결과 제목이 막대 뒤에 있을 때는 계속 보여 준다.
    const observer = new IntersectionObserver(([e]) => setBelow(!e.isIntersecting && e.boundingClientRect.top > 0), { rootMargin: "0px 0px -96px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId]);

  const show = () => {
    const target = document.getElementById(targetId);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <AnimatePresence>
      {below && <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ duration: reduce ? 0 : 0.25 }}
        className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
        <button type="button" onClick={show} className="mx-auto flex min-h-12 w-full max-w-md items-center justify-between rounded-sm bg-[#2d2017] px-4 text-sm font-semibold text-[#f5efe6]">
          <span>{label}</span><span aria-hidden="true">보기 ↓</span></button>
      </motion.div>}
    </AnimatePresence>
  );
}
