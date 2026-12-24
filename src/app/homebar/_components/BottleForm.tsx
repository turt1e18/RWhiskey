"use client";
import { useState } from "react";
import { cleanName, kindsFor, MAX_NAME, type BarOption, type Bottle } from "@/lib/homebar/homebar";

const FIELD = "min-h-11 w-full rounded-none border-b border-[#8d7355] bg-[#1d130e] text-base font-normal placeholder:text-[#bda98c] [color-scheme:dark]";
const NO_KIND = "none";

/** 목록에 없는 술을 이름과 가까운 종류로 더한다. 종류는 사용자가 고른 것만 쓴다. */
export default function BottleForm({ initialName, all, bottles, onAdd, onClose }: { initialName: string; all: BarOption[]; bottles: Bottle[]; onAdd: (b: Bottle) => void; onClose: () => void }) {
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState("");
  const clean = cleanName(name);
  const taken = bottles.some(b => b.name.toLowerCase() === clean.toLowerCase());

  return (
    <form className="flex flex-col gap-4 bg-[#211711] p-4" onSubmit={e => {
      e.preventDefault();
      if (!clean || !kind || taken) return;
      onAdd({ name: clean, ingredientId: kind === NO_KIND ? null : Number(kind) });
      onClose();
    }}>
      <label className="flex flex-col gap-1 text-sm font-bold">술 이름
        <input value={name} onChange={e => setName(e.target.value)} maxLength={MAX_NAME} autoFocus placeholder="예: 봄베이 사파이어" className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-bold">어떤 술에 가까운가요?
        <select value={kind} onChange={e => setKind(e.target.value)} className={FIELD}>
          <option value="" disabled>종류를 골라 주세요</option>
          {kindsFor(all).map(g => <optgroup key={g.title} label={g.title}>{g.options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>)}
          <option value={NO_KIND}>맞는 종류가 없어요</option>
        </select>
      </label>
      <p role="status" className="text-[13px] text-[#bda98c]">{taken ? "이미 추가한 술이에요."
        : kind === NO_KIND ? "이름만 저장해요. 이 술로 만드는 레시피는 아직 없어요." : "고른 종류가 들어가는 레시피에 이 술을 써요."}</p>
      <div className="flex gap-4">
        <button type="submit" disabled={!clean || !kind || taken} className="min-h-11 text-sm font-bold text-[#ffb247] underline underline-offset-4 disabled:opacity-50">추가하기</button>
        <button type="button" onClick={onClose} className="min-h-11 text-sm underline underline-offset-2">닫기</button>
      </div>
    </form>
  );
}
