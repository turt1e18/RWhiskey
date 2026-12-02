"use client";
import {useEffect,useRef,type ReactNode} from 'react';

/** 조치 확인 상자. 열리면 확정 버튼으로 포커스, Esc·취소는 닫고 원래 누른 버튼으로 포커스를 돌려준다. */
export function ConfirmBox({label,children,confirmLabel,busy,onConfirm,onCancel,returnTo,className,confirmClass,cancelClass}:{
  label:string;children:ReactNode;confirmLabel:string;busy:boolean;onConfirm:()=>void;onCancel:()=>void;
  /** 상자를 연 버튼. 여는 순간 그 버튼이 막혀 포커스를 잃으므로 여는 쪽이 기억해 넘긴다. */
  returnTo:HTMLElement|null;
  className:string;confirmClass:string;cancelClass:string;
}){
  const confirmRef=useRef<HTMLButtonElement>(null);
  useEffect(()=>{confirmRef.current?.focus();},[]);
  // 확인 중에는 원래 버튼이 막혀 있으므로, 닫혀서 다시 풀린 뒤에 포커스를 준다.
  const cancel=()=>{onCancel();setTimeout(()=>returnTo?.focus());};
  return <div role="alertdialog" aria-label={label} className={className} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();cancel();}}}>
    {children}
    <div className="mt-2 flex flex-wrap gap-2">
      <button ref={confirmRef} type="button" disabled={busy} onClick={onConfirm} className={confirmClass}>{confirmLabel}</button>
      <button type="button" onClick={cancel} className={cancelClass}>취소</button>
    </div>
  </div>;
}
