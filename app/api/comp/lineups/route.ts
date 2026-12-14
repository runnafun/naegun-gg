import { NextRequest, NextResponse } from "next/server";

import { ALL_COMP_TYPES, type CompType } from "@/app/lib/comp/core";
import { championNameById, getLineups, getTeamLogos } from "@/app/lib/comp/server";

export const dynamic = "force-dynamic";

const PAGE = 20;

// NGG_COMP_V2 — GET ?type=돌진&champ=Ahri&league=LCK&won=1&offset=0 → 최근 프로 조합
// 한 경기의 두 팀을 각각 한 줄로 돌려준다.
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const type = ALL_COMP_TYPES.includes(params.get("type") as CompType) ? (params.get("type") as CompType) : null;
    const champs = (params.get("champ") ?? "")
      .split(".")
      .map((id) => championNameById(id))
      .filter((name): name is string => Boolean(name))
      .slice(0, 5);
    const league = (params.get("league") ?? "").slice(0, 20);
    const wonOnly = params.get("won") === "1";
    const offset = Math.max(0, Math.min(5000, Number(params.get("offset")) || 0));

    const [file, logos] = await Promise.all([getLineups(), getTeamLogos()]);
    const leagues = [...new Set((file?.games ?? []).map((game) => game.lg))].sort();
    const rows = [];
    let total = 0;
    for (const game of file?.games ?? []) {
      if (league && game.lg !== league) continue;
      for (const side of [1, 2] as const) {
        const picks = side === 1 ? game.bp : game.rp;
        const won = game.w === side;
        if (type && (side === 1 ? game.bt : game.rt) !== type) continue;
        if (wonOnly && !won) continue;
        if (champs.length && !champs.every((name) => picks.includes(name))) continue;
        if (total >= offset && rows.length < PAGE) {
          rows.push({
            id: `${game.id}#${side}`,
            d: game.d,
            t: game.t,
            pt: game.pt,
            team: side === 1 ? game.b : game.r,
            opp: side === 1 ? game.r : game.b,
            logo: logos[side === 1 ? game.b : game.r] ?? null,
            oppLogo: logos[side === 1 ? game.r : game.b] ?? null,
            side,
            picks,
            oppPicks: side === 1 ? game.rp : game.bp,
            type: side === 1 ? game.bt : game.rt,
            oppType: side === 1 ? game.rt : game.bt,
            won,
            len: game.len,
            vod: game.vod,
          });
        }
        total++;
      }
    }
    return NextResponse.json(
      { ok: true, rows, total, offset, pageSize: PAGE, leagues },
      { headers: { "Cache-Control": "public, max-age=120" } },
    );
  } catch (error) {
    console.error("COMP_LINEUPS", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, rows: [], total: 0, leagues: [] }, { status: 500 });
  }
}
