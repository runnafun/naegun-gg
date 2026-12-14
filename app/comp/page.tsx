// NGG_COMP_V3 — 조합: 유형별 안내와 최근 프로 조합 목록
import type { Metadata } from "next";

import CompShell from "../components/comp/CompShell";
import LineupBrowser from "../components/comp/LineupBrowser";
import { getCompAssets } from "../lib/comp/assets";
import { ALL_COMP_TYPES, type CompType } from "../lib/comp/core";
import { CHAMPION_LIST, CHAMPION_TAGS, championNameById, getCompStats } from "../lib/comp/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "프로 조합 | 내전.GG",
  description: "프로 경기에서 나온 조합을 유형·챔피언별로 찾아봅니다.",
};

type Props = { searchParams: Promise<{ type?: string | string[]; champ?: string | string[] }> };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function LineupsPage({ searchParams }: Props) {
  const params = await searchParams;
  const [stats, assets] = await Promise.all([getCompStats(), getCompAssets()]);
  const type = ALL_COMP_TYPES.includes(first(params.type) as CompType) ? (first(params.type) as CompType) : null;
  const picked = first(params.champ)
    .split(".")
    .map((id) => championNameById(id))
    .filter((name): name is string => Boolean(name))
    .slice(0, 3)
    .map((name) => CHAMPION_TAGS[name].id);

  const types = stats
    ? Object.fromEntries(
        ALL_COMP_TYPES.map((name) => {
          const stat = stats.types[name];
          return [name, { teams: stat.teams, wins: stat.wins, early: stat.byLength[0], late: stat.byLength[2] }];
        }),
      )
    : {};

  return (
    <CompShell
      menu="comp"
      tab="lineups"
      title="프로 조합을 확인하세요"
      description="프로 경기에서 실제로 나온 조합을 유형·챔피언별로 찾아보세요"
      champions={CHAMPION_LIST}
      imageBase={assets.championBase}
    >
      <LineupBrowser
        champions={CHAMPION_LIST}
        imageBase={assets.championBase}
        types={types}
        totalTeams={stats ? stats.games * 2 : 0}
        initialType={type}
        initialChampions={picked}
      />
      <p className="ngg-comp-source">
        조합 유형은 챔피언 성향으로 계산한 추정입니다. 목록은 가장 최근 프로 경기 기준입니다. 프로 경기 데이터 출처:{" "}
        <a href="https://lol.fandom.com" target="_blank" rel="noopener noreferrer">
          Leaguepedia
        </a>{" "}
        (CC BY-SA 3.0).
      </p>
    </CompShell>
  );
}
