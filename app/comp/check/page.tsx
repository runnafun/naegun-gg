// NGG_COMP_V2 — 조합 체크
import type { Metadata } from "next";

import CompChecker from "../../components/comp/CompChecker";
import CompShell from "../../components/comp/CompShell";
import { getCompAssets } from "../../lib/comp/assets";
import { CHAMPION_LIST, CHAMPION_TAGS, championNameById, getCompStats } from "../../lib/comp/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "조합 체크 | 내전.GG",
  description: "챔피언 5명을 고르면 조합 유형과 프로 경기 기준 지표를 바로 보여줍니다.",
};

type Props = { searchParams: Promise<{ a?: string | string[]; b?: string | string[] }> };

/** 주소의 a=Rumble.Vi.Ahri.Jinx.Lulu 를 [탑, 정글, 미드, 원딜, 서폿] 으로 바꾼다 */
function parsePicks(value: string | string[] | undefined): (string | null)[] {
  const ids = ((Array.isArray(value) ? value[0] : value) ?? "").split(".").slice(0, 5);
  const seen = new Set<string>();
  return [0, 1, 2, 3, 4].map((index) => {
    const name = championNameById(ids[index] ?? "");
    if (!name || seen.has(name)) return null;
    seen.add(name);
    return name;
  });
}

export default async function CompCheckPage({ searchParams }: Props) {
  const params = await searchParams;
  const [stats, assets] = await Promise.all([getCompStats(), getCompAssets()]);
  const mine = parsePicks(params.a);
  const enemy = parsePicks(params.b).map((name) => (name && mine.includes(name) ? null : name));

  return (
    <CompShell
      menu="comp"
      tab="check"
      title="조합을 미리 확인하세요"
      description="챔피언 5명을 고르면 조합 유형과 프로 경기 기준 지표를 바로 보여줍니다"
      champions={CHAMPION_LIST}
      imageBase={assets.championBase}
    >
      <CompChecker tags={CHAMPION_TAGS} stats={stats} imageBase={assets.championBase} initialMine={mine} initialEnemy={enemy} />
    </CompShell>
  );
}
