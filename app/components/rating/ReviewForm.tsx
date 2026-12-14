"use client";

// NGG_RATING_V2 — 한줄 평가 박스 안의 입력창 (작성자 공개)
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  gameName: string;
  tagLine: string;
};

type Load =
  | { state: "loading" }
  | { state: "login" }
  | { state: "self" }
  | { state: "blocked" }
  | { state: "error" }
  | { state: "ready"; mineId: string | null };

const REVIEW_MAX = 60;

const ERRORS: Record<string, string> = {
  LOGIN_REQUIRED: "로그인이 필요합니다.",
  NOT_PLAYED_TOGETHER: "내전을 같이 한 회원에게만 한줄평을 남길 수 있습니다.",
  SELF_RATING: "자기 자신에게는 한줄평을 남길 수 없습니다.",
  TARGET_NOT_FOUND: "소환사를 찾을 수 없습니다.",
  COMMENT_TOO_LONG: `한줄평은 ${REVIEW_MAX}자까지 쓸 수 있습니다.`,
  COMMENT_REQUIRED: "한줄평을 입력해 주세요.",
};

const PLACEHOLDER: Record<Load["state"], string> = {
  loading: "한줄평을 남겨보세요",
  login: "로그인하면 한줄평을 남길 수 있습니다",
  self: "",
  blocked: "내전을 같이 한 회원만 한줄평을 남길 수 있습니다",
  error: "잠시 후 다시 시도해 주세요",
  ready: "같이 한 내전은 어땠나요? (내 닉네임과 함께 공개됩니다)",
};

export default function ReviewForm({ gameName, tagLine }: Props) {
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    const query = `gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`;
    fetch(`/api/reviews?${query}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!alive) return;
        if (!data?.ok) setLoad({ state: "error" });
        else if (!data.loggedIn) setLoad({ state: "login" });
        else if (data.self) setLoad({ state: "self" });
        else if (!data.eligible) setLoad({ state: "blocked" });
        else {
          setComment(typeof data.mine?.comment === "string" ? data.mine.comment : "");
          setLoad({ state: "ready", mineId: data.mine?.id ?? null });
        }
      })
      .catch(() => {
        if (alive) setLoad({ state: "error" });
      });
    return () => {
      alive = false;
    };
  }, [gameName, tagLine, reloadKey]);

  async function send(method: "POST" | "DELETE", body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/reviews", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        setError(ERRORS[data?.error] ?? "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }
      if (method === "DELETE") setComment("");
      setReloadKey((value) => value + 1);
      router.refresh();
    } catch {
      setError("처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  // 내 프로필에서는 입력창을 보여주지 않는다.
  if (load.state === "self") return null;

  const ready = load.state === "ready";
  const mineId = ready ? load.mineId : null;
  const login = () => {
    location.href = `/api/auth/discord?next=${encodeURIComponent(location.pathname + location.search)}`;
  };

  return (
    <form
      className="ngg-review-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (load.state === "login") login();
        else if (ready && comment.trim()) void send("POST", { gameName, tagLine, comment });
      }}
    >
      <div className="ngg-review-form-row">
        <input
          type="text"
          value={comment}
          maxLength={REVIEW_MAX}
          disabled={!ready || busy}
          aria-label="한줄평"
          placeholder={PLACEHOLDER[load.state]}
          onChange={(event) => setComment(event.target.value)}
        />

        {ready && (
          <i>
            {Array.from(comment).length}/{REVIEW_MAX}
          </i>
        )}

        {load.state === "login" && <button type="submit">로그인</button>}

        {ready && (
          <button type="submit" disabled={!comment.trim() || busy}>
            {busy ? "저장 중…" : mineId ? "수정" : "등록"}
          </button>
        )}

        {mineId && (
          <button
            type="button"
            className="ngg-review-form-delete"
            disabled={busy}
            onClick={() => {
              if (window.confirm("내가 쓴 한줄평을 삭제할까요?")) void send("DELETE", { id: mineId });
            }}
          >
            삭제
          </button>
        )}
      </div>

      {error && <p className="ngg-rate-error">{error}</p>}
    </form>
  );
}
