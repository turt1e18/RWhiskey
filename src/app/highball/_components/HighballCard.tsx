"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRef } from "react";
import type { Highball } from "@/lib/highball/match";
import HighballRecipe from "./HighballRecipe";

type Props = { recipe: Highball; order: number; featured: boolean; note?: string; open: boolean; onToggle: () => void };

export default function HighballCard({ recipe, order, featured, note, open, onToggle }: Props) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLLIElement>(null);
  const panel = `highball-${recipe.id}`;
  // 위에서 펼쳐져 있던 카드가 접히면 누른 카드가 화면 위로 밀려 나갈 수 있다.
  const keepInView = () => {
    if (open && (ref.current?.getBoundingClientRect().top ?? 0) < 0) ref.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <motion.li ref={ref} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(order, 6) * 0.05 }}
      className={`rounded-sm bg-white/50 ${featured ? "border-2 border-[#4a3728]/60" : "border border-[#4a3728]/25"}`}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={onToggle} className="flex min-h-14 w-full items-center justify-between gap-3 p-3 text-left">
          <span className="flex flex-col gap-0.5">
            {note && <span className="text-xs text-amber-900">{note}</span>}
            <span className={featured ? "font-serif text-xl font-bold" : "text-sm font-semibold"}>{recipe.nameKo}</span>
            <span className="text-xs text-stone-700">{recipe.ingredients.filter(i => !i.optional).map(i => i.name).join(" + ")} · 약 {Math.round(recipe.abvPercent)}%</span>
          </span>
          <span aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}>▾</span>
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && <motion.div id={panel} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.3, ease: "easeInOut" }} onAnimationComplete={keepInView} className="overflow-hidden">
          <HighballRecipe recipe={recipe} />
        </motion.div>}
      </AnimatePresence>
    </motion.li>
  );
}
