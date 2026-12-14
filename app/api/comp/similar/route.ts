import { NextRequest, NextResponse } from "next/server";

import { cleanChampionNames, findSimilarGames, getTeamLogos } from "@/app/lib/comp/server";

export const dynamic = "force-dynamic";

// NGG_COMP_V1 — GET ?mine=A|B|C|D|E&enemy=... → 닮은 프로 경기
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const mine = cleanChampionNames(params.get("mine"));
    const enemy = cleanChampionNames(params.get("enemy"));
    if (mine.length < 3) return NextResponse.json({ ok: true, games: [] });
    const [found, logos] = await Promise.all([findSimilarGames(mine, enemy), getTeamLogos()]);
    const games = found.map((game) => ({ ...game, blueLogo: logos[game.blueTeam] ?? null, redLogo: logos[game.redTeam] ?? null }));
    return NextResponse.json(
      { ok: true, games },
      { headers: { "Cache-Control": "public, max-age=300" } },
    );
  } catch (error) {
    console.error("COMP_SIMILAR", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, games: [] }, { status: 500 });
  }
}
