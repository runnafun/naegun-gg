"use client";

// NGG_RATING_V2 — 관리자 전용 한줄평 삭제
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ReviewDeleteButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (busy || !window.confirm("이 한줄평을 삭제할까요?")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/reviews", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) window.alert("삭제하지 못했습니다.");
      router.refresh();
    } catch {
      window.alert("삭제하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="ngg-review-delete" disabled={busy} onClick={() => void remove()}>
      삭제
    </button>
  );
}
