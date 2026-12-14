"use client";

/* eslint-disable @next/next/no-img-element */
// NGG_COMP_V2 — 챔피언 표: 포지션·기간으로 거르고, 제목을 눌러 정렬한다.
import { useMemo, useState } from "react";

import { ROLES, type Role } from "@/app/lib/comp/core";
import type { ChampionStat } from "@/app/lib/comp/stats";

import PosIcon from "./PosIcon";
import Rate from "./Rate";

export type ChampionRow = { name: string; id: string; ko: string; all?: ChampionStat; recent?: ChampionStat };

type Props = {
  rows: ChampionRow[];
  games: { all: number; recent: number };
  recentFrom: string;
  imageBase: string;
};

type SortKey = "presence" | "win" | "pick" | "ban" | "games";

type Item = {
  row: ChampionRow;
  picks: number;
  wins: number;
  win: number;
  pick: number;
  ban: number;
  presence: number;
  mainRole: Role;
};

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "win", label: "승률" },
  { key: "pick", label: "픽률" },
  { key: "ban", label: "밴률" },
  { key: "presence", label: "밴픽률" },
  { key: "games", label: "판수" },
];

export default function ChampionTable({ rows, games, recentFrom, imageBase }: Props) {
  const [role, setRole] = useState<Role | null>(null);
  const [scope, setScope] = useState<"recent" | "all">("recent");
  const [sort, setSort] = useState<SortKey>("presence");
  const [desc, setDesc] = useState(true);

  const total = games[scope] || 1;
  const minGames = scope === "recent" ? 5 : 20;

  const list = useMemo(() => {
    const out: Item[] = [];
    for (const row of rows) {
      const stat = row[scope];
      if (!stat) continue;
      const [picks, wins] = role ? stat.r[role] ?? [0, 0] : [stat.p, stat.w];
      if (picks < minGames) continue;
      out.push({
        row,
        picks,
        wins,
        win: picks ? wins / picks : 0,
        pick: picks / total,
        ban: stat.b / total,
        presence: (picks + stat.b) / total,
        // 이 챔피언이 주로 가는 포지션
        mainRole: role ?? ROLES.reduce((best, r) => ((stat.r[r]?.[0] ?? 0) > (stat.r[best]?.[0] ?? 0) ? r : best), ROLES[0]),
      });
    }
    const value = (item: Item) => (sort === "games" ? item.picks : item[sort]);
    return out.sort((a, b) => (desc ? value(b) - value(a) : value(a) - value(b)));
  }, [rows, scope, role, sort, desc, total, minGames]);

  const pct = (value: number) => `${(value * 100).toFixed(1)}%`;

  return (
    <section className="ngg-comp-card">
      <div className="ngg-comp-filters">
        <div className="ngg-comp-pills">
          <button type="button" className={role === null ? "on" : ""} onClick={() => setRole(null)}>
            전체
          </button>
          {ROLES.map((r) => (
            <button type="button" key={r} className={role === r ? "on" : ""} onClick={() => setRole(r)}>
              <PosIcon role={r} size={16} label />
            </button>
          ))}
        </div>
        <div className="ngg-comp-pills">
          <button type="button" className={scope === "recent" ? "on" : ""} onClick={() => setScope("recent")}>
            최근 {games.recent.toLocaleString()}판
          </button>
          <button type="button" className={scope === "all" ? "on" : ""} onClick={() => setScope("all")}>
            전체 {games.all.toLocaleString()}판
          </button>
        </div>
      </div>

      <div className="ngg-comp-table-wrap">
        <table className="ngg-comp-table">
          <thead>
            <tr>
              <th className="rank">#</th>
              <th className="name">챔피언</th>
              {COLUMNS.map((column) => (
                <th key={column.key}>
                  <button
                    type="button"
                    className={sort === column.key ? "on" : ""}
                    onClick={() => {
                      if (sort === column.key) setDesc((value) => !value);
                      else {
                        setSort(column.key);
                        setDesc(true);
                      }
                    }}
                  >
                    {column.label}
                    {sort === column.key ? (desc ? " ▼" : " ▲") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((item, index) => (
              <tr key={item.row.id}>
                <td className="rank">{index + 1}</td>
                <td className="name">
                  <a href={`/champions/${item.row.id}?role=${item.mainRole}`}>
                    <img src={`${imageBase}${item.row.id}.png`} alt="" loading="lazy" />
                    <span>
                      <strong>{item.row.ko}</strong>
                      <em>
                        <PosIcon role={item.mainRole} size={13} label />
                      </em>
                    </span>
                  </a>
                </td>
                <td>
                  <Rate games={item.picks} wins={item.wins} hideCount />
                </td>
                <td>{pct(item.pick)}</td>
                <td>{pct(item.ban)}</td>
                <td>
                  <span className="ngg-comp-bar">
                    <i style={{ width: `${Math.min(100, item.presence * 100)}%` }} />
                    <b>{pct(item.presence)}</b>
                  </span>
                </td>
                <td className="dim">{item.picks.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="ngg-comp-empty">조건에 맞는 챔피언이 없습니다.</p>}
      </div>
      <p className="ngg-comp-table-note">
        {scope === "recent" ? `${recentFrom} 이후 프로 경기 기준. ` : "수집한 전체 기간 기준. "}
        {minGames}판 미만은 뺐습니다. 밴률은 포지션과 상관없이 챔피언 전체 기준입니다. 승률은 50%와 차이가 확인될 때만 색이 붙습니다.
      </p>
    </section>
  );
}
