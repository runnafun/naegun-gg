"use client";

/* eslint-disable @next/next/no-img-element */

// NGG_COMP_V1 — 조합 체크: 챔피언을 고르면 조합 유형과 프로 기준 지표를 바로 보여준다.
import { useEffect, useMemo, useRef, useState } from "react";

import {
  ALL_COMP_TYPES,
  DEFAULT_NORM,
  ROLES,
  classify,
  isSignificant,
  percent,
  teamProfile,
  type TagTable,
  type TeamProfile,
  type Verdict,
} from "@/app/lib/comp/core";
import { matchChampion } from "@/app/lib/comp/search";
import type { CompStats, SimilarGame, Tally } from "@/app/lib/comp/stats";
import { TYPE_INFO } from "@/app/lib/comp/type-info";

import PosIcon from "./PosIcon";

import "./comp.css";

type Picks = (string | null)[];

type Props = {
  tags: TagTable;
  stats: CompStats | null;
  imageBase: string;
  initialMine: Picks;
  initialEnemy: Picks;
};

function tone(tally: Tally | undefined, minGames = 100): "up" | "down" | "flat" | "none" {
  if (!tally || tally[0] < 30) return "none";
  if (!isSignificant(tally[1], tally[0], minGames)) return "flat";
  return tally[1] / tally[0] >= 0.5 ? "up" : "down";
}

function Rate({ tally, unit = "판", minGames = 100 }: { tally: Tally | undefined; unit?: string; minGames?: number }) {
  if (!tally || tally[0] === 0) return <span className="ngg-comp-rate none">기록 없음</span>;
  const kind = tone(tally, minGames);
  return (
    <span className={`ngg-comp-rate ${kind}`}>
      <b>{percent(tally[1], tally[0])}</b>
      <small>
        {tally[0].toLocaleString()}
        {unit}
        {kind === "none" ? " · 표본 부족" : ""}
      </small>
    </span>
  );
}

function toQuery(tags: TagTable, picks: Picks): string {
  return picks.map((name) => (name ? tags[name]?.id ?? "" : "")).join(".");
}

export default function CompChecker({ tags, stats, imageBase, initialMine, initialEnemy }: Props) {
  const [mine, setMine] = useState<Picks>(initialMine);
  const [enemy, setEnemy] = useState<Picks>(initialEnemy);
  const [showEnemy, setShowEnemy] = useState(initialEnemy.some(Boolean));
  const [picker, setPicker] = useState<{ team: "mine" | "enemy"; index: number } | null>(null);
  const [query, setQuery] = useState("");
  const [allRoles, setAllRoles] = useState(false);
  const [similar, setSimilar] = useState<{ key: string; games: SimilarGame[] } | null>(null);
  const [copied, setCopied] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const norm = stats?.norm ?? DEFAULT_NORM;
  const image = (name: string) => `${imageBase}${tags[name]?.id ?? "Aatrox"}.png`;
  const ko = (name: string) => tags[name]?.ko ?? name;

  const mineProfile = useMemo(() => teamProfile(tags, mine), [tags, mine]);
  const enemyProfile = useMemo(() => teamProfile(tags, enemy), [tags, enemy]);
  const mineVerdict = useMemo(() => classify(mineProfile, norm), [mineProfile, norm]);
  const enemyVerdict = useMemo(() => classify(enemyProfile, norm), [enemyProfile, norm]);

  // 주소에 현재 조합을 담아 둔다 (링크를 복사해 디스코드에 붙일 수 있게).
  useEffect(() => {
    const params = new URLSearchParams();
    if (mine.some(Boolean)) params.set("a", toQuery(tags, mine));
    if (enemy.some(Boolean)) params.set("b", toQuery(tags, enemy));
    const text = params.toString();
    const next = `${location.pathname}${text ? `?${text}` : ""}`;
    if (next !== location.pathname + location.search) history.replaceState(null, "", next);
  }, [tags, mine, enemy]);

  // 닮은 프로 경기 (5명이 다 정해졌을 때만)
  const mineNames = mine.filter((name): name is string => Boolean(name));
  const enemyNames = enemy.filter((name): name is string => Boolean(name));
  const similarKey = mineNames.length === 5 && stats ? `${mineNames.join("|")}//${enemyNames.join("|")}` : "";
  useEffect(() => {
    if (!similarKey) return;
    let alive = true;
    const [a, b] = similarKey.split("//");
    const timer = setTimeout(() => {
      fetch(`/api/comp/similar?mine=${encodeURIComponent(a)}&enemy=${encodeURIComponent(b)}`)
        .then((response) => response.json())
        .then((data) => {
          if (alive) setSimilar({ key: similarKey, games: Array.isArray(data?.games) ? data.games : [] });
        })
        .catch(() => {
          if (alive) setSimilar({ key: similarKey, games: [] });
        });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [similarKey]);

  useEffect(() => {
    if (!picker) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPicker(null);
    };
    window.addEventListener("keydown", onKey);
    const focus = setTimeout(() => searchRef.current?.focus(), 30);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(focus);
    };
  }, [picker]);

  const taken = useMemo(() => new Set([...mine, ...enemy].filter(Boolean) as string[]), [mine, enemy]);

  /** 선택 창에 보여줄 챔피언: 그 포지션에서 프로가 자주 쓴 순서 → 나머지 가나다순 */
  const options = useMemo(() => {
    if (!picker) return [] as { name: string; usual: boolean }[];
    const role = ROLES[picker.index];
    const all = Object.keys(tags);
    const games = (name: string) => stats?.champions.all[name]?.r[role]?.[0] ?? 0;
    const q = query.trim();
    const matches = (name: string) => matchChampion(q, tags[name].ko, name, tags[name].id);
    const usual = all.filter((name) => games(name) >= 5).sort((a, b) => games(b) - games(a));
    const rest = all.filter((name) => games(name) < 5).sort((a, b) => tags[a].ko.localeCompare(tags[b].ko, "ko"));
    const list = q || allRoles || usual.length === 0 ? [...usual, ...rest] : usual;
    return list.filter(matches).map((name) => ({ name, usual: games(name) >= 5 }));
  }, [picker, tags, stats, query, allRoles]);

  function openPicker(team: "mine" | "enemy", index: number) {
    setQuery("");
    setAllRoles(false);
    setPicker({ team, index });
  }

  function choose(name: string | null) {
    if (!picker) return;
    const update = (picks: Picks) => picks.map((value, index) => (index === picker.index ? name : value));
    if (picker.team === "mine") setMine(update);
    else setEnemy(update);
    // 다음 빈 자리로 바로 넘어간다.
    const picks = update(picker.team === "mine" ? mine : enemy);
    const nextEmpty = picks.findIndex((value, index) => !value && index > picker.index);
    if (name && nextEmpty >= 0) openPicker(picker.team, nextEmpty);
    else setPicker(null);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("이 주소를 복사하세요", location.href);
    }
  }

  function reset() {
    setMine([null, null, null, null, null]);
    setEnemy([null, null, null, null, null]);
    setSimilar(null);
  }

  const slots = (team: "mine" | "enemy", picks: Picks) => (
    <div className={`ngg-comp-team ${team}`}>
      <div className="ngg-comp-team-title">
        <span>{team === "mine" ? "우리 팀" : "상대 팀"}</span>
        <small>{picks.filter(Boolean).length}/5</small>
      </div>
      <div className="ngg-comp-slots">
        {ROLES.map((role, index) => {
          const name = picks[index];
          return (
            <button type="button" key={role} className={`ngg-comp-slot${name ? " filled" : ""}`} onClick={() => openPicker(team, index)}>
              {name ? <img src={image(name)} alt="" /> : <span className="ngg-comp-slot-empty">+</span>}
              <em>
                <PosIcon role={role} size={16} label />
              </em>
              <strong>{name ? ko(name) : "선택"}</strong>
            </button>
          );
        })}
      </div>
    </div>
  );

  const engageTally = (profile: TeamProfile) => stats?.engage[Math.min(profile.engagers, 4)];
  const scaleTally = (profile: TeamProfile) => stats?.scale?.[profile.sums.scale >= 9 ? 3 : profile.sums.scale >= 6 ? 2 : profile.sums.scale >= 3 ? 1 : 0];

  function checklist(profile: TeamProfile, verdict: Verdict) {
    const items: { kind: "good" | "warn" | "info"; text: string; badge: "프로 데이터" | "일반론" }[] = [];
    const e = engageTally(profile);
    const eRate = e && e[0] ? ` 프로에서 이니시 ${Math.min(profile.engagers, 4)}명${profile.engagers >= 4 ? " 이상" : ""} 조합의 승률은 ${percent(e[1], e[0])}입니다 (${e[0].toLocaleString()}팀).` : "";
    if (profile.engagers <= 1) items.push({ kind: "warn", text: `싸움을 열 수단이 부족합니다 (${profile.engagers}명).${eRate}`, badge: "프로 데이터" });
    else if (profile.engagers >= 3) items.push({ kind: "good", text: `싸움을 열 수단이 충분합니다 (${profile.engagers}명).${eRate}`, badge: "프로 데이터" });
    else items.push({ kind: "info", text: `싸움을 열 수단은 평균 수준입니다 (${profile.engagers}명).${eRate}`, badge: "프로 데이터" });

    const s = scaleTally(profile);
    if (profile.sums.scale >= 9) items.push({ kind: "warn", text: `후반 지향이 매우 강합니다. 초중반을 버틸 계획이 필요합니다.${s && s[0] ? ` 프로 승률 ${percent(s[1], s[0])} (${s[0].toLocaleString()}팀).` : ""}`, badge: "프로 데이터" });
    else if (profile.sums.scale <= 2) items.push({ kind: "info", text: `후반 캐리력이 낮습니다. 길어지기 전에 끝내야 합니다.${s && s[0] ? ` 프로 승률 ${percent(s[1], s[0])} (${s[0].toLocaleString()}팀).` : ""}`, badge: "프로 데이터" });

    if (profile.ad >= 4) items.push({ kind: "warn", text: "물리 피해에 쏠려 있어 상대가 방어구를 맞추기 쉽습니다. (프로 데이터에서는 승률 차이가 없었습니다)", badge: "일반론" });
    else if (profile.ap >= 4) items.push({ kind: "warn", text: "마법 피해에 쏠려 있어 상대가 마법 저항을 맞추기 쉽습니다. (프로 데이터에서는 승률 차이가 없었습니다)", badge: "일반론" });

    const lengths = stats?.types[verdict.type]?.byLength;
    if (lengths && verdict.type !== "혼합") {
      const rates = lengths.map((t) => (t[0] >= 100 ? t[1] / t[0] : null));
      const [early, , late] = rates;
      if (early !== null && late !== null && Math.abs(early - late) >= 0.04) {
        items.push({
          kind: "info",
          text: early > late
            ? `이 유형은 길어질수록 약해집니다. 28분 미만 ${percent(lengths[0][1], lengths[0][0])} → 35분 이상 ${percent(lengths[2][1], lengths[2][0])}.`
            : `이 유형은 길어질수록 강해집니다. 28분 미만 ${percent(lengths[0][1], lengths[0][0])} → 35분 이상 ${percent(lengths[2][1], lengths[2][0])}.`,
          badge: "프로 데이터",
        });
      }
    }
    return items;
  }

  function pairsOf(picks: Picks) {
    if (!stats) return [];
    const names = picks.filter(Boolean) as string[];
    const out: { a: string; b: string; tally: Tally }[] = [];
    for (const [a, b, games, wins] of stats.pairs) {
      if (names.includes(a) && names.includes(b)) out.push({ a, b, tally: [games, wins] });
    }
    // 50%에서 3%p 이상 벗어난 페어만, 차이가 큰 순서로 4개까지
    const gap = (pair: { tally: Tally }) => Math.abs(pair.tally[1] / pair.tally[0] - 0.5);
    return out.filter((pair) => gap(pair) >= 0.03).sort((x, y) => gap(y) - gap(x)).slice(0, 4);
  }

  function laneOf(index: number): { tally: Tally } | null {
    const a = mine[index];
    const b = enemy[index];
    if (!stats || !a || !b || a === b) return null;
    const [first, second] = a < b ? [a, b] : [b, a];
    const row = stats.lanes.find((lane) => lane[0] === ROLES[index] && lane[1] === first && lane[2] === second);
    if (!row) return null;
    // 저장된 승수는 가나다순 앞 챔피언 기준이므로, 우리 챔피언 기준으로 바꾼다.
    return { tally: [row[3], first === a ? row[4] : row[3] - row[4]] };
  }

  const diagnosis = (title: string, picks: Picks, profile: TeamProfile, verdict: Verdict | null) => (
    <section className="ngg-comp-card">
      <div className="ngg-comp-card-title">
        <span>{title}</span>
        {verdict && <small>유형 판정은 추정입니다</small>}
      </div>
      {!verdict ? (
        <p className="ngg-comp-empty">
          {profile.count === 0 ? "챔피언을 고르면 조합을 진단합니다." : `${5 - profile.count}명을 더 고르면 조합 유형이 나옵니다.`}
        </p>
      ) : (
        <div className="ngg-comp-card-body">
          <div className="ngg-comp-verdict">
            <span className={`ngg-comp-type t-${ALL_COMP_TYPES.indexOf(verdict.type)}`}>{verdict.type} 조합</span>
            <p>
              <b>{TYPE_INFO[verdict.type].summary}</b>
              {verdict.type === "혼합" ? ` · 가장 가까운 성향은 ${ALL_COMP_TYPES[verdict.z.indexOf(Math.max(...verdict.z))]}` : ""}
            </p>
            <p className="ngg-comp-plan">{TYPE_INFO[verdict.type].plan}</p>
          </div>

          <div className="ngg-comp-numbers">
            <div>
              <em>이니시 수단</em>
              <strong>{profile.engagers}명</strong>
              <Rate tally={engageTally(profile)} unit="팀" />
            </div>
            <div>
              <em>피해 구성</em>
              <strong>
                AD {profile.ad} · AP {profile.ap}
              </strong>
              <span className="ngg-comp-rate flat">
                <small>{profile.ad >= 4 || profile.ap >= 4 ? "한쪽으로 쏠림" : "균형"}</small>
              </span>
            </div>
            <div>
              <em>이 유형의 프로 승률</em>
              <strong>{stats ? percent(stats.types[verdict.type].wins, stats.types[verdict.type].teams) : "-"}</strong>
              <span className="ngg-comp-rate flat">
                <small>{stats ? `${stats.types[verdict.type].teams.toLocaleString()}팀 · 유형 간 차이 작음` : "집계 전"}</small>
              </span>
            </div>
          </div>

          {stats && (
            <div className="ngg-comp-lengths">
              {["28분 미만", "28~35분", "35분 이상"].map((label, index) => (
                <div key={label}>
                  <em>{label}</em>
                  <Rate tally={stats.types[verdict.type].byLength[index]} unit="팀" />
                </div>
              ))}
            </div>
          )}

          <ul className="ngg-comp-checks">
            {checklist(profile, verdict).map((item, index) => (
              <li key={index} className={item.kind}>
                <span>{item.text}</span>
                <i>{item.badge}</i>
              </li>
            ))}
          </ul>

          {stats && (
            <div className="ngg-comp-champs">
              {picks.map((name, index) => {
                if (!name) return null;
                const role = ROLES[index];
                const all = stats.champions.all[name];
                const recent = stats.champions.recent[name];
                return (
                  <a key={role} className="ngg-comp-champ" href={`/champions/${tags[name].id}?role=${role}`} title={`${ko(name)} 빌드·상성 보기`}>
                    <img src={image(name)} alt="" />
                    <div>
                      <strong>{ko(name)}</strong>
                      <em>
                        <PosIcon role={role} size={14} label />
                      </em>
                    </div>
                    <div>
                      <em>이 포지션 승률</em>
                      <Rate tally={all?.r[role]} minGames={60} />
                    </div>
                    <div>
                      <em>최근 픽·밴</em>
                      <span className="ngg-comp-rate flat">
                        <b>{recent && stats.recentGames ? `${(((recent.p + recent.b) / stats.recentGames) * 100).toFixed(0)}%` : "-"}</b>
                        <small>{recent ? `픽 ${recent.p} · 밴 ${recent.b}` : "기록 없음"}</small>
                      </span>
                    </div>
                  </a>
                );
              })}
            </div>
          )}

          {pairsOf(picks).length > 0 && (
            <div className="ngg-comp-pairs">
              <h3>눈에 띄는 챔피언 페어 (같은 팀일 때 프로 승률)</h3>
              {pairsOf(picks).map((pair) => (
                <div key={`${pair.a}|${pair.b}`}>
                  <span>
                    <img src={image(pair.a)} alt="" />
                    <img src={image(pair.b)} alt="" />
                    {ko(pair.a)} + {ko(pair.b)}
                  </span>
                  <Rate tally={pair.tally} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );

  const matchup = mineVerdict && enemyVerdict && stats && mineVerdict.type !== enemyVerdict.type
    ? stats.matchups[mineVerdict.type]?.[enemyVerdict.type]
    : undefined;
  const lanes = ROLES.map((role, index) => ({ role, index, lane: laneOf(index) })).filter((row) => mine[row.index] && enemy[row.index]);

  return (
    <div className="ngg-comp">
      <div className="ngg-comp-board">
        {slots("mine", mine)}
        {showEnemy ? slots("enemy", enemy) : (
          <button type="button" className="ngg-comp-add-enemy" onClick={() => setShowEnemy(true)}>
            + 상대 팀도 넣어서 비교하기
          </button>
        )}
        <div className="ngg-comp-actions">
          <button type="button" onClick={copyLink} disabled={!mine.some(Boolean)}>
            {copied ? "복사했습니다" : "링크 복사"}
          </button>
          <button type="button" onClick={reset} disabled={!mine.some(Boolean) && !enemy.some(Boolean)}>
            초기화
          </button>
        </div>
      </div>

      {diagnosis("우리 조합 진단", mine, mineProfile, mineVerdict)}

      {showEnemy && enemyProfile.count > 0 && diagnosis("상대 조합 진단", enemy, enemyProfile, enemyVerdict)}

      {showEnemy && (mineVerdict && enemyVerdict || lanes.length > 0) && (
        <section className="ngg-comp-card">
          <div className="ngg-comp-card-title">
            <span>맞대결</span>
          </div>
          <div className="ngg-comp-card-body">
            {mineVerdict && enemyVerdict && (
              <div className="ngg-comp-versus">
                <span className={`ngg-comp-type t-${ALL_COMP_TYPES.indexOf(mineVerdict.type)}`}>{mineVerdict.type}</span>
                <b>vs</b>
                <span className={`ngg-comp-type t-${ALL_COMP_TYPES.indexOf(enemyVerdict.type)}`}>{enemyVerdict.type}</span>
                <p>
                  {mineVerdict.type === enemyVerdict.type
                    ? "같은 유형끼리의 대결입니다."
                    : !matchup || matchup[0] < 100
                      ? "프로 경기 표본이 부족해 유형 상성을 말하기 어렵습니다."
                      : isSignificant(matchup[1], matchup[0])
                        ? `프로에서 ${mineVerdict.type} 조합이 ${enemyVerdict.type} 조합을 상대로 ${percent(matchup[1], matchup[0])} 이겼습니다 (${matchup[0]}판).`
                        : `프로 기준으로 뚜렷한 유형 상성은 없습니다 (${percent(matchup[1], matchup[0])}, ${matchup[0]}판).`}
                </p>
              </div>
            )}
            {lanes.length > 0 && (
              <div className="ngg-comp-lanes">
                <h3>포지션별 맞상대 (우리 챔피언 기준 프로 승률)</h3>
                {lanes.map(({ role, index, lane }) => (
                  <div key={role}>
                    <em>
                      <PosIcon role={role} size={18} />
                    </em>
                    <span>
                      <img src={image(mine[index]!)} alt="" />
                      {ko(mine[index]!)}
                    </span>
                    <b>vs</b>
                    <span>
                      <img src={image(enemy[index]!)} alt="" />
                      {ko(enemy[index]!)}
                    </span>
                    {lane ? <Rate tally={lane.tally} minGames={60} /> : <span className="ngg-comp-rate none">표본 부족</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {similarKey && (
        <section className="ngg-comp-card">
          <div className="ngg-comp-card-title">
            <span>닮은 프로 경기</span>
            <small>우리 조합과 챔피언이 많이 겹치는 경기</small>
          </div>
          <div className="ngg-comp-card-body">
            {similar?.key !== similarKey ? (
              <p className="ngg-comp-empty">찾는 중…</p>
            ) : similar.games.length === 0 ? (
              <p className="ngg-comp-empty">챔피언이 3명 이상 겹치는 프로 경기가 없습니다.</p>
            ) : (
              similar.games.map((game) => (
                <div key={game.gameId} className="ngg-comp-game">
                  <div className="ngg-comp-game-head">
                    <strong>
                      {game.blueTeam} vs {game.redTeam}
                    </strong>
                    <span>
                      {game.tournament} · {game.date}
                      {game.patch ? ` · 패치 ${game.patch}` : ""}
                      {game.lengthMinutes ? ` · ${Math.round(game.lengthMinutes)}분` : ""}
                    </span>
                  </div>
                  {[1, 2].map((side) => {
                    const picks = side === 1 ? game.bluePicks : game.redPicks;
                    const ours = side === game.side;
                    const won = ours ? game.won : !game.won;
                    return (
                      <div key={side} className={`ngg-comp-game-row${ours ? " ours" : ""}`}>
                        <em>
                          {(side === 1 ? game.blueLogo : game.redLogo) && (
                            <img className="ngg-comp-team-logo small" src={(side === 1 ? game.blueLogo : game.redLogo)!} alt="" />
                          )}
                          {side === 1 ? game.blueTeam : game.redTeam}
                        </em>
                        <span>
                          {picks.map((name) => (
                            <img key={name} src={image(name)} alt={ko(name)} title={ko(name)} className={ours && mineNames.includes(name) ? "hit" : ""} />
                          ))}
                        </span>
                        <b className={won ? "win" : "lose"}>{won ? "승" : "패"}</b>
                      </div>
                    );
                  })}
                  <p>
                    {game.side === 1 ? game.blueTeam : game.redTeam}의 조합이 우리와 {game.overlap}명 겹칩니다.
                    {game.vod && (
                      <a href={game.vod} target="_blank" rel="noopener noreferrer">
                        경기 영상
                      </a>
                    )}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      <p className="ngg-comp-source">
        {stats ? (
          <>
            프로 통계는 {stats.from} ~ {stats.to}의 주요 리그 {stats.games.toLocaleString()}판 기준입니다. 최근 지표는 {stats.recentFrom} 이후 {stats.recentGames.toLocaleString()}판입니다.
            <br />
            승률 숫자는 50%와 차이가 확인될 때만 색으로 표시하고, 표본이 적으면 회색으로 둡니다. 프로 경기 데이터 출처:{" "}
            <a href="https://lol.fandom.com" target="_blank" rel="noopener noreferrer">
              Leaguepedia
            </a>{" "}
            (CC BY-SA 3.0).
          </>
        ) : (
          "프로 통계를 준비하는 중입니다. 지금은 조합 유형 진단만 볼 수 있습니다."
        )}
      </p>

      {picker && (
        <div
          className="ngg-comp-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPicker(null);
          }}
        >
          <div className="ngg-comp-picker" role="dialog" aria-modal="true" aria-label="챔피언 선택">
            <div className="ngg-comp-picker-head">
              <span>
                {picker.team === "mine" ? "우리 팀" : "상대 팀"} <PosIcon role={ROLES[picker.index]} size={18} label />
              </span>
              <button type="button" onClick={() => setPicker(null)} aria-label="닫기">
                ×
              </button>
            </div>
            <div className="ngg-comp-picker-tools">
              <input
                ref={searchRef}
                type="text"
                value={query}
                placeholder="챔피언 검색 (초성 가능: ㅇㄹ)"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  const first = options.find((option) => !taken.has(option.name));
                  if (event.key === "Enter" && !event.nativeEvent.isComposing && first) choose(first.name);
                }}
              />
              <label>
                <input type="checkbox" checked={allRoles} onChange={(event) => setAllRoles(event.target.checked)} />
                전체 챔피언
              </label>
            </div>
            <div className="ngg-comp-picker-grid">
              {(picker.team === "mine" ? mine : enemy)[picker.index] && (
                <button type="button" className="clear" onClick={() => choose(null)}>
                  <span>비우기</span>
                </button>
              )}
              {options.map((option) => (
                <button
                  type="button"
                  key={option.name}
                  disabled={taken.has(option.name)}
                  className={option.usual ? "" : "rare"}
                  onClick={() => choose(option.name)}
                >
                  <img src={image(option.name)} alt="" loading="lazy" />
                  <span>{ko(option.name)}</span>
                </button>
              ))}
              {options.length === 0 && <p>찾는 챔피언이 없습니다.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
