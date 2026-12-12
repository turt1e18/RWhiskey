"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

/** 탭 안에서 처음 들어온 한 번만, 가죽 표지가 열리며 펼침면이 드러난다. 모션 줄이기 설정이면 건너뛴다. */
export function OpeningCover() {
  const calm = useReducedMotion();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (calm || window.sessionStorage.getItem("notes-cover")) return;
    window.sessionStorage.setItem("notes-cover", "1");
    setOpen(true);
  }, [calm]);
  if (!open) return null;
  return (
    <motion.div aria-hidden className="bg-notes-desk pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-3" style={{ perspective: 1800 }}
      initial={{ opacity: 1 }} animate={{ opacity: [1, 1, 0] }} transition={{ duration: 1.6, times: [0, 0.5, 1] }} onAnimationComplete={() => setOpen(false)}>
      <motion.div className="leather-inner relative flex min-h-[60vh] w-[min(600px,92vw)] flex-col items-center justify-center rounded-[14px] text-[#fdfbf7]/90 shadow-2xl md:min-h-[calc(100dvh-12rem)]"
        style={{ transformOrigin: "left center", boxShadow: "0 30px 80px rgba(0,0,0,0.6), 0 0 0 8px #2a1810, 0 0 0 10px #1A110D" }}
        initial={{ rotateY: 0 }} animate={{ rotateY: [0, 0, -100] }} transition={{ duration: 1.6, times: [0, 0.4, 1], ease: "easeInOut" }}>
        <div className="pointer-events-none absolute inset-3 rounded-md border border-dashed border-[#c9a14a]/30" />
        <p className="text-xs uppercase tracking-[0.4em] text-[#c9a14a]">The Whisky Bar</p>
        <p className="mt-3 font-serif text-3xl tracking-wider">테이스팅 노트</p>
      </motion.div>
    </motion.div>
  );
}
