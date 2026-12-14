// NGG_COMP_V3 — 챔피언: 프로 경기 기준 챔피언 표
import type { Metadata } from "next";

import ChampionTable, { type ChampionRow } from "../components/comp/ChampionTable";
import CompShell from "../components/comp/CompShell";
import { getCompAssets } from "../lib/comp/assets";
import { CHAMPION_LIST, getCompStats } from "../lib/comp/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "챔피언 분석 | 내전.GG",
  description: "프로 경기 기준 챔피언 승률·픽률·밴률과 빌드, 상성 정보.",
};

export default async function ChampionsPage() {
  const [stats, assets] = await Promise.all([getCompStats(), getCompAssets()]);
  const rows: ChampionRow[] = stats
    ? CHAMPION_LIST.map((c) => ({ ...c, all: stats.champions.all[c.name], recent: stats.champions.recent[c.name] })).filter(
        (row) => row.all || row.recent,
      )
    : [];

  return (
    <CompShell
      menu="champions"
      title="챔피언 정보를 확인하세요"
      description="프로 경기 기록으로 보는 챔피언별 승률과 빌드, 상성"
      champions={CHAMPION_LIST}
      imageBase={assets.championBase}
    >
      {stats ? (
        <>
          <ChampionTable
            rows={rows}
            games={{ all: stats.games, recent: stats.recentGames }}
            recentFrom={stats.recentFrom}
            imageBase={assets.championBase}
          />
          <p className="ngg-comp-source">
            {stats.from} ~ {stats.to} 주요 리그 {stats.games.toLocaleString()}판. 프로 경기 데이터 출처:{" "}
            <a href="https://lol.fandom.com" target="_blank" rel="noopener noreferrer">
              Leaguepedia
            </a>{" "}
            (CC BY-SA 3.0).
          </p>
        </>
      ) : (
        <section className="ngg-comp-card">
          <p className="ngg-comp-empty">프로 통계를 준비하는 중입니다.</p>
        </section>
      )}
    </CompShell>
  );
}
