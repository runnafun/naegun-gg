"use client";

// NGG_RATING_V2 — 별점 입력 모달 (익명)
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import "./rating.css";

export type RatingScrim = {
  code: string;
  type: "NORMAL" | "RANKED";
  date: string;
  sameTeam: boolean | null;
  myStars: number | null;
};

type Props = {
  target: { gameName: string; tagLine: string };
  /** 내전이 이미 정해진 경우(내전정보 화면) 내전 선택 단계를 건너뛴다. */
  fixedScrim?: RatingScrim;
  onClose: () => void;
  onSaved: (result: { code: string; stars: number }) => void;
};

type Load =
  | { state: "loading" }
  | { state: "login" }
  | { state: "self" }
  | { state: "error"; message: string }
  | { state: "ready"; scrims: RatingScrim[] };

const STAR_LABELS = ["", "아쉬웠어요", "그저 그랬어요", "괜찮았어요", "좋았어요", "최고였어요"];

const ERRORS: Record<string, string> = {
  LOGIN_REQUIRED: "로그인이 필요합니다.",
  NOT_PLAYED_TOGETHER: "같이 한 내전에서만 별점을 남길 수 있습니다.",
  SELF_RATING: "자기 자신에게는 별점을 남길 수 없습니다.",
  TARGET_NOT_FOUND: "소환사를 찾을 수 없습니다.",
  INVALID_INPUT: "별점을 선택해 주세요.",
};

function scrimLabel(scrim: RatingScrim) {
  return scrim.type === "RANKED" ? "랭크내전" : "일반내전";
}

function teamLabel(scrim: RatingScrim) {
  if (scrim.sameTeam === null) return "";
  return scrim.sameTeam ? "같은 팀" : "상대 팀";
}

export default function RatingModal({ target, fixedScrim, onClose, onSaved }: Props) {
  const [mounted, setMounted] = useState(false);
  const [load, setLoad] = useState<Load>(
    fixedScrim ? { state: "ready", scrims: [fixedScrim] } : { state: "loading" },
  );
  const [scrim, setScrim] = useState<RatingScrim | null>(fixedScrim ?? null);
  const [stars, setStars] = useState(fixedScrim?.myStars ?? 0);
  const [hover, setHover] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setMounted(true);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useEffect(() => {
    if (fixedScrim) return;
    let alive = true;
    const query = `gameName=${encodeURIComponent(target.gameName)}&tagLine=${encodeURIComponent(target.tagLine)}`;
    fetch(`/api/ratings?${query}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!alive) return;
        if (!data?.ok) {
          setLoad({ state: "error", message: ERRORS[data?.error] ?? "목록을 불러오지 못했습니다." });
        } else if (!data.loggedIn) {
          setLoad({ state: "login" });
        } else if (data.self) {
          setLoad({ state: "self" });
        } else {
          setLoad({ state: "ready", scrims: Array.isArray(data.scrims) ? data.scrims : [] });
        }
      })
      .catch(() => {
        if (alive) setLoad({ state: "error", message: "목록을 불러오지 못했습니다." });
      });
    return () => {
      alive = false;
    };
  }, [fixedScrim, target.gameName, target.tagLine]);

  function choose(next: RatingScrim) {
    setScrim(next);
    setStars(next.myStars ?? 0);
    setHover(0);
    setError("");
  }

  async function save() {
    if (!scrim || stars < 1 || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameName: target.gameName,
          tagLine: target.tagLine,
          code: scrim.code,
          stars,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        setError(ERRORS[data?.error] ?? "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }
      onSaved({ code: scrim.code, stars });
      onClose();
    } catch {
      setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setSaving(false);
    }
  }

  if (!mounted) return null;

  const shown = hover || stars;
  const login = () => {
    location.href = `/api/auth/discord?next=${encodeURIComponent(location.pathname + location.search)}`;
  };

  return createPortal(
    <div
      className="ngg-rate-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ngg-rate-modal" role="dialog" aria-modal="true" aria-label="별점 남기기">
        <div className="ngg-rate-title">
          <span>{scrim ? "별점을 남겨주세요" : "같이 한 내전을 선택해주세요"}</span>
          <button type="button" className="ngg-rate-close" onClick={onClose} aria-label="닫기">
            ×
          </button>
        </div>

        <div className="ngg-rate-body">
          <p className="ngg-rate-target">
            {target.gameName}
            <span>#{target.tagLine}</span>
          </p>

          {load.state === "loading" && <p className="ngg-rate-note">같이 한 내전을 찾고 있습니다…</p>}

          {load.state === "login" && (
            <>
              <p className="ngg-rate-note">별점은 로그인한 회원만 남길 수 있습니다.</p>
              <div className="ngg-rate-actions">
                <button type="button" className="ngg-rate-primary" onClick={login}>
                  디스코드로 로그인
                </button>
              </div>
            </>
          )}

          {load.state === "self" && (
            <p className="ngg-rate-note">자기 자신에게는 별점을 남길 수 없습니다.</p>
          )}

          {load.state === "error" && <p className="ngg-rate-note">{load.message}</p>}

          {load.state === "ready" && !scrim && load.scrims.length === 0 && (
            <p className="ngg-rate-note">
              이 소환사와 같이 한 내전이 없습니다.
              <br />
              별점은 내전을 같이 한 회원끼리만 남길 수 있습니다.
            </p>
          )}

          {load.state === "ready" && !scrim && load.scrims.length > 0 && (
            <ul className="ngg-rate-scrims">
              {load.scrims.map((item) => (
                <li key={item.code}>
                  <button type="button" onClick={() => choose(item)}>
                    <strong>{item.code}</strong>
                    <span>
                      {[scrimLabel(item), teamLabel(item), item.date].filter(Boolean).join(" · ")}
                    </span>
                    <em className={item.myStars ? "done" : ""}>
                      {item.myStars ? `★ ${item.myStars} · 수정` : "선택"}
                    </em>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {scrim && (
            <>
              <div className="ngg-rate-scrim-chosen">
                <strong>{scrim.code}</strong>
                <span>
                  {[scrimLabel(scrim), teamLabel(scrim), scrim.date].filter(Boolean).join(" · ")}
                </span>
                {!fixedScrim && (
                  <button type="button" onClick={() => setScrim(null)}>
                    다른 내전 선택
                  </button>
                )}
              </div>

              <div
                className="ngg-rate-picker"
                role="radiogroup"
                aria-label="별점"
                onMouseLeave={() => setHover(0)}
              >
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={stars === value}
                    aria-label={`${value}점`}
                    className={value <= shown ? "on" : ""}
                    onMouseEnter={() => setHover(value)}
                    onFocus={() => setHover(value)}
                    onBlur={() => setHover(0)}
                    onClick={() => setStars(value)}
                  >
                    ★
                  </button>
                ))}
              </div>

              <p className="ngg-rate-picked">
                {shown ? `${shown}점 · ${STAR_LABELS[shown]}` : "별을 눌러 점수를 선택하세요"}
              </p>

              <p className="ngg-rate-hint ngg-rate-anon">
                별점은 익명입니다. 누가 줬는지는 기록되지 않아 관리자도 알 수 없습니다.
              </p>

              {error && <p className="ngg-rate-error">{error}</p>}

              <div className="ngg-rate-actions">
                <button type="button" onClick={onClose}>
                  취소
                </button>
                <button
                  type="button"
                  className="ngg-rate-primary"
                  disabled={stars < 1 || saving}
                  onClick={() => void save()}
                >
                  {saving ? "저장 중…" : scrim.myStars ? "수정하기" : "등록하기"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
