"use client";

/* eslint-disable @next/next/no-img-element */
// NGG_COMP_V2 — 프로 조합 둘러보기: 유형·챔피언·리그로 걸러 최근 프로 조합을 본다.
import { useEffect, useMemo, useState } from "react";

import { ALL_COMP_TYPES, percent, type CompType } from "@/app/lib/comp/core";
import { matchChampion, searchRank } from "@/app/lib/comp/search";
import { TYPE_INFO } from "@/app/lib/comp/type-info";

import type { ChampionOption } from "./ChampionSearch";

type TypeStat = { teams: number; wins: number; early: [number, number]; late: [number, number] };

type Row = {
  id: string;
  d: string;
  t: string;
  pt: string | null;
  team: string;
  opp: string;
  logo: string | null;
  oppLogo: string | null;
  side: 1 | 2;
  picks: string[];
  oppPicks: string[];
  type: CompType;
  oppType: CompType;
  won: boolean;
  len: number | null;
  vod: string | null;
};

type Props = {
  champions: ChampionOption[];
  imageBase: string;
  types: Partial<Record<CompType, TypeStat>>;
  totalTeams: number;
  initialType: CompType | null;
  initialChampions: string[];
};

export default function LineupBrowser({ champions, imageBase, types, totalTeams, initialType, initialChampions }: Props) {
  const [type, setType] = useState<CompType | null>(initialType);
  const [picked, setPicked] = useState<string[]>(initialChampions);
  const [league, setLeague] = useState("");
  const [wonOnly, setWonOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ key: string; rows: Row[]; total: number } | null>(null);
  const [leagues, setLeagues] = useState<string[]>([]);
  const [more, setMore] = useState(false);

  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const byName = useMemo(() => new Map(champions.map((c) => [c.name, c])), [champions]);
  const idOf = (name: string) => byName.get(name)?.id ?? name;
  const koOf = (name: string) => byName.get(name)?.ko ?? name;

  const key = `${type ?? ""}|${picked.join(".")}|${league}|${wonOnly ? 1 : 0}`;
  const url = (offset: number) => {
    const params = new URLSearchParams();
    if (type) params.set("type", type);
    if (picked.length) params.set("champ", picked.join("."));
    if (league) params.set("league", league);
    if (wonOnly) params.set("won", "1");
    if (offset) params.set("offset", String(offset));
    return `/api/comp/lineups?${params.toString()}`;
  };

  useEffect(() => {
    let alive = true;
    fetch(url(0))
      .then((response) => response.json())
      .then((data) => {
        if (!alive) return;
        setResult({ key, rows: data.rows ?? [], total: data.total ?? 0 });
        if (Array.isArray(data.leagues) && data.leagues.length) setLeagues(data.leagues);
      })
      .catch(() => {
        if (alive) setResult({ key, rows: [], total: 0 });
      });
    // 주소에도 담아 둔다 (공유용)
    const params = new URLSearchParams();
    if (type) params.set("type", type);
    if (picked.length) params.set("champ", picked.join("."));
    const text = params.toString();
    history.replaceState(null, "", `${location.pathname}${text ? `?${text}` : ""}`);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function loadMore() {
    if (!result || more) return;
    setMore(true);
    try {
      const data = await fetch(url(result.rows.length)).then((response) => response.json());
      setResult((current) => (current && current.key === key ? { ...current, rows: [...current.rows, ...(data.rows ?? [])] } : current));
    } finally {
      setMore(false);
    }
  }

  const suggestions = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return champions
      .filter((c) => !picked.includes(c.id) && matchChampion(q, c.ko, c.name, c.id))
      .sort((a, b) => searchRank(q, a.ko) - searchRank(q, b.ko))
      .slice(0, 6);
  }, [champions, picked, query]);

  const loading = result?.key !== key;
  const checkLink = (row: Row) => `/comp/check?a=${row.picks.map(idOf).join(".")}&b=${row.oppPicks.map(idOf).join(".")}`;

  return (
      <section className="ngg-comp-card">
        <div className="ngg-comp-filters">
          <div className="ngg-comp-pills">
            <button type="button" className={type === null ? "on" : ""} onClick={() => setType(null)}>
              전체 유형
            </button>
            {ALL_COMP_TYPES.map((name, index) => (
              <button type="button" key={name} className={type === name ? "on" : ""} onClick={() => setType(type === name ? null : name)}>
                <i className={`ngg-comp-dot t-${index}`} />
                {name}
              </button>
            ))}
          </div>
          <div className="ngg-comp-pills">
            <button type="button" className={league === "" ? "on" : ""} onClick={() => setLeague("")}>
              전체 리그
            </button>
            {leagues.map((name) => (
              <button type="button" key={name} className={league === name ? "on" : ""} onClick={() => setLeague(name)}>
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="ngg-comp-filters second">
          <div className="ngg-comp-pick-filter">
            {picked.map((id) => (
              <button type="button" key={id} className="chip" onClick={() => setPicked(picked.filter((value) => value !== id))} title="빼기">
                <img src={`${imageBase}${id}.png`} alt="" />
                {byId.get(id)?.ko ?? id} ×
              </button>
            ))}
            {picked.length < 3 && (
              <div className="ngg-comp-search small">
                <input
                  type="text"
                  value={query}
                  placeholder={picked.length ? "챔피언 추가" : "이 챔피언이 들어간 조합만"}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing && suggestions[0]) {
                      setPicked([...picked, suggestions[0].id]);
                      setQuery("");
                    }
                  }}
                />
                {suggestions.length > 0 && (
                  <ul>
                    {suggestions.map((option) => (
                      <li key={option.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setPicked([...picked, option.id]);
                            setQuery("");
                          }}
                        >
                          <img src={`${imageBase}${option.id}.png`} alt="" />
                          {option.ko}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          <div className="ngg-comp-pills">
            <button type="button" className={wonOnly ? "on" : ""} onClick={() => setWonOnly(!wonOnly)}>
              이긴 조합만
            </button>
          </div>
        </div>

        {type && (
          <div className="ngg-comp-typeinfo">
            <span className={`ngg-comp-type t-${ALL_COMP_TYPES.indexOf(type)}`}>{type}</span>
            <div>
              <strong>{TYPE_INFO[type].summary}</strong>
              <p>{TYPE_INFO[type].plan}</p>
            </div>
            {types[type] && (
              <dl>
                <div>
                  <dt>프로 비중</dt>
                  <dd>{percent(types[type]!.teams, totalTeams)}</dd>
                </div>
                <div>
                  <dt>승률</dt>
                  <dd>{percent(types[type]!.wins, types[type]!.teams)}</dd>
                </div>
                <div>
                  <dt>28분 미만</dt>
                  <dd>{percent(types[type]!.early[1], types[type]!.early[0])}</dd>
                </div>
                <div>
                  <dt>35분 이상</dt>
                  <dd>{percent(types[type]!.late[1], types[type]!.late[0])}</dd>
                </div>
              </dl>
            )}
          </div>
        )}

        <div className="ngg-comp-lineups">
          {loading ? (
            <p className="ngg-comp-empty">불러오는 중…</p>
          ) : result.rows.length === 0 ? (
            <p className="ngg-comp-empty">조건에 맞는 최근 프로 조합이 없습니다.</p>
          ) : (
            <>
              <p className="ngg-comp-count">
                {type ? `${type} 조합 ` : ""}
                {result.total.toLocaleString()}개
              </p>
              {result.rows.map((row) => (
                <div key={row.id} className="ngg-comp-lineup">
                  <div className="who">
                    <b className={row.won ? "win" : "lose"}>{row.won ? "승" : "패"}</b>
                    {row.logo ? <img className="ngg-comp-team-logo" src={row.logo} alt="" loading="lazy" /> : <span className="ngg-comp-team-logo" />}
                    <div>
                      <strong>{row.team}</strong>
                      <em>
                        {row.t} · {row.d}
                        {row.len ? ` · ${row.len}분` : ""}
                      </em>
                    </div>
                  </div>
                  <div className="picks">
                    <span className={`ngg-comp-type t-${ALL_COMP_TYPES.indexOf(row.type)}`}>{row.type}</span>
                    {row.picks.map((name) => (
                      <a key={name} href={`/champions/${idOf(name)}`} title={koOf(name)}>
                        <img src={`${imageBase}${idOf(name)}.png`} alt={koOf(name)} loading="lazy" />
                      </a>
                    ))}
                  </div>
                  <div className="picks opp">
                    <em>vs</em>
                    {row.oppLogo && <img className="ngg-comp-team-logo small" src={row.oppLogo} alt="" loading="lazy" />}
                    <em>{row.opp}</em>
                    {row.oppPicks.map((name) => (
                      <img key={name} src={`${imageBase}${idOf(name)}.png`} alt={koOf(name)} title={koOf(name)} loading="lazy" />
                    ))}
                  </div>
                  <div className="links">
                    <a href={checkLink(row)}>조합 체크</a>
                    {row.vod && (
                      <a href={row.vod} target="_blank" rel="noopener noreferrer">
                        영상
                      </a>
                    )}
                  </div>
                </div>
              ))}
              {result.rows.length < result.total && (
                <button type="button" className="ngg-comp-more" onClick={loadMore} disabled={more}>
                  {more ? "불러오는 중…" : "더 보기"}
                </button>
              )}
            </>
          )}
        </div>
      </section>
  );
}
