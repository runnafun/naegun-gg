import { NextRequest, NextResponse } from "next/server";

import { findRatingTarget, getRatingViewer } from "@/app/lib/rating-viewer";
import {
  RatingError,
  getScrimRatingTargets,
  getSharedScrims,
  parseStars,
  saveRating,
} from "@/app/lib/user-rating";

export const dynamic = "force-dynamic";

// NGG_RATING_V2 — 별점 (익명)
const HEADERS = { "Cache-Control": "no-store" };
const CODE = /^[NR]\d{1,6}$/;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: HEADERS });
}

/**
 * GET ?gameName=&tagLine=  → 그 회원과 같이 한 내전 목록
 * GET ?code=R123           → 그 내전에서 별점을 줄 수 있는 상대 목록
 */
export async function GET(request: NextRequest) {
  try {
    const viewer = await getRatingViewer();
    if (!viewer) return json({ ok: true, loggedIn: false });

    const params = request.nextUrl.searchParams;
    const code = (params.get("code") ?? "").trim().toUpperCase();

    if (code) {
      if (!CODE.test(code)) return json({ ok: false, error: "INVALID_CODE" }, 400);
      const targets = await getScrimRatingTargets(viewer.id, code);
      return json({ ok: true, loggedIn: true, eligible: Boolean(targets), targets: targets ?? [] });
    }

    const target = await findRatingTarget(params.get("gameName"), params.get("tagLine"));
    if (!target) return json({ ok: false, error: "TARGET_NOT_FOUND" }, 404);
    if (target.userId === viewer.id) {
      return json({ ok: true, loggedIn: true, self: true, scrims: [] });
    }

    return json({
      ok: true,
      loggedIn: true,
      self: false,
      scrims: await getSharedScrims(viewer.id, target.userId),
    });
  } catch (error) {
    console.error("RATING_GET", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "SERVER_ERROR" }, 500);
  }
}

/** POST { gameName, tagLine, code, stars } → 별점 저장/수정 */
export async function POST(request: NextRequest) {
  try {
    const viewer = await getRatingViewer();
    if (!viewer) return json({ ok: false, error: "LOGIN_REQUIRED" }, 401);

    const body = await request.json().catch(() => null);
    const code = String(body?.code ?? "").trim().toUpperCase();
    const stars = parseStars(body?.stars);
    if (!CODE.test(code) || stars === null) return json({ ok: false, error: "INVALID_INPUT" }, 400);

    const target = await findRatingTarget(body?.gameName, body?.tagLine);
    if (!target) return json({ ok: false, error: "TARGET_NOT_FOUND" }, 404);

    const summary = await saveRating({ raterId: viewer.id, targetId: target.userId, code, stars });
    return json({ ok: true, summary });
  } catch (error) {
    if (error instanceof RatingError) {
      return json({ ok: false, error: error.code }, error.code === "NOT_PLAYED_TOGETHER" ? 403 : 400);
    }
    console.error("RATING_POST", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "SERVER_ERROR" }, 500);
  }
}
