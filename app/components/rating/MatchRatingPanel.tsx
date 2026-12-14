"use client";

// NGG_RATING_V2 — 내전정보 화면: 이 내전을 같이 한 회원에게 별점 주기
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import RatingModal, { type RatingScrim } from "./RatingModal";
import Stars from "./Stars";

import "./rating.css";

type Player = {
  nickname: string;
  gameName?: string | null;
  tagLine?: string | null;
  profileIcon: string;
};

type Target = {
  gameName: string;
  tagLine: string;
  sameTeam: boolean | null;
  myStars: number | null;
};

type Props = {
  code: string;
  type: "NORMAL" | "RANKED";
  players: Player[];
};

const key = (gameName?: string | null, tagLine?: string | null) =>
  `${gameName ?? ""}#${tagLine ?? ""}`.toLowerCase();

export default function MatchRatingPanel({ code, type, players }: Props) {
  const router = useRouter();
  const [targets, setTargets] = useState<Target[] | null>(null);
  const [active, setActive] = useState<Target | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/ratings?code=${encodeURIComponent(code)}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => {
        if (alive && data?.ok && data.loggedIn && data.eligible && Array.isArray(data.targets)) {
          setTargets(data.targets);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [code]);

  const close = useCallback(() => setActive(null), []);

  // 참가자가 아니거나 아직 평가할 수 없는 내전이면 아무것도 표시하지 않는다.
  if (!targets || targets.length === 0) return null;

  const icons = new Map(players.map((player) => [key(player.gameName, player.tagLine), player.profileIcon]));

  const fixed: RatingScrim | undefined = active
    ? {
        code,
        type,
        date: "",
        sameTeam: active.sameTeam,
        myStars: active.myStars,
      }
    : undefined;

  return (
    <section className="match-lookup-players ngg-match-rate">
      <h2 className="match-lookup-section-title">
        별점 남기기
        <small>이 내전을 같이 한 회원에게 익명으로 별점을 남길 수 있습니다.</small>
      </h2>

      <div className="ngg-match-rate-list">
        {targets.map((target) => (
          <div className="ngg-match-rate-row" key={key(target.gameName, target.tagLine)}>
            <div className="ngg-match-rate-player">
              {icons.get(key(target.gameName, target.tagLine)) && (
                <img src={icons.get(key(target.gameName, target.tagLine))} alt="" />
              )}
              <span>
                {target.gameName}#{target.tagLine}
              </span>
            </div>

            <span className={`ngg-match-rate-team ${target.sameTeam === false ? "enemy" : ""}`}>
              {target.sameTeam === null ? "" : target.sameTeam ? "같은 팀" : "상대 팀"}
            </span>

            <div className="ngg-match-rate-mine">
              {target.myStars ? <Stars value={target.myStars} /> : <span>아직 남기지 않음</span>}
            </div>

            <button type="button" onClick={() => setActive(target)}>
              {target.myStars ? "수정" : "별점 주기"}
            </button>
          </div>
        ))}
      </div>

      {active && fixed && (
        <RatingModal
          target={{ gameName: active.gameName, tagLine: active.tagLine }}
          fixedScrim={fixed}
          onClose={close}
          onSaved={(result) => {
            setTargets((list) =>
              (list ?? []).map((item) =>
                key(item.gameName, item.tagLine) === key(active.gameName, active.tagLine)
                  ? { ...item, myStars: result.stars }
                  : item,
              ),
            );
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
