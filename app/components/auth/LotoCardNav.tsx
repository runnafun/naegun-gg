"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Reuse UserMenu's existing authenticated response; no additional auth/DB request.
export default function LotoCardNav({ allowed }: { allowed: boolean }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector("header .nav")); }, []);
  return allowed && target ? createPortal(<a className="nav-item" href="/lotocard">롤토카드</a>, target) : null;
}
