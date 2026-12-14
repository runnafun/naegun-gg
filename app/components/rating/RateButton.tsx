"use client";

// NGG_RATING_V2 — 프로필의 "별점 추가하기" 버튼 (익명 별점)
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";

import RatingModal from "./RatingModal";

type Props = {
  kind?: "stars";
  gameName: string;
  tagLine: string;
  label: string;
  className?: string;
};

export default function RateButton({ gameName, tagLine, label, className }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const saved = useCallback(() => router.refresh(), [router]);

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </button>

      {open && <RatingModal target={{ gameName, tagLine }} onClose={close} onSaved={saved} />}
    </>
  );
}
