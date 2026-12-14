import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/app/lib/prisma";
import { findRatingTarget, getRatingViewer } from "@/app/lib/rating-viewer";
import {
  REVIEW_MAX,
  RatingError,
  cleanComment,
  deleteReview,
  getMyReview,
  hasPlayedTogether,
  saveReview,
} from "@/app/lib/user-rating";

export const dynamic = "force-dynamic";

// NGG_RATING_V2 — 한줄평 (작성자 공개)
const HEADERS = { "Cache-Control": "no-store" };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: HEADERS });
}

/** GET ?gameName=&tagLine= → 내가 이 회원에게 한줄평을 쓸 수 있는지 + 내가 쓴 한줄평 */
export async function GET(request: NextRequest) {
  try {
    const viewer = await getRatingViewer();
    if (!viewer) return json({ ok: true, loggedIn: false });

    const params = request.nextUrl.searchParams;
    const target = await findRatingTarget(params.get("gameName"), params.get("tagLine"));
    if (!target) return json({ ok: false, error: "TARGET_NOT_FOUND" }, 404);
    if (target.userId === viewer.id) return json({ ok: true, loggedIn: true, self: true });

    return json({
      ok: true,
      loggedIn: true,
      self: false,
      eligible: await hasPlayedTogether(viewer.id, target.userId),
      mine: await getMyReview(viewer.id, target.userId),
    });
  } catch (error) {
    console.error("REVIEW_GET", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "SERVER_ERROR" }, 500);
  }
}

/** POST { gameName, tagLine, comment } → 한줄평 저장/수정 */
export async function POST(request: NextRequest) {
  try {
    const viewer = await getRatingViewer();
    if (!viewer) return json({ ok: false, error: "LOGIN_REQUIRED" }, 401);

    const body = await request.json().catch(() => null);
    if (typeof body?.comment === "string" && Array.from(body.comment.trim()).length > REVIEW_MAX) {
      return json({ ok: false, error: "COMMENT_TOO_LONG" }, 400);
    }
    const comment = cleanComment(body?.comment);
    if (!comment) return json({ ok: false, error: "COMMENT_REQUIRED" }, 400);

    const target = await findRatingTarget(body?.gameName, body?.tagLine);
    if (!target) return json({ ok: false, error: "TARGET_NOT_FOUND" }, 404);

    await saveReview({ authorId: viewer.id, targetId: target.userId, comment });
    return json({ ok: true });
  } catch (error) {
    if (error instanceof RatingError) {
      return json({ ok: false, error: error.code }, error.code === "NOT_PLAYED_TOGETHER" ? 403 : 400);
    }
    console.error("REVIEW_POST", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "SERVER_ERROR" }, 500);
  }
}

/** DELETE { id } → 작성자 본인 또는 관리자 */
export async function DELETE(request: NextRequest) {
  try {
    const viewer = await getRatingViewer();
    if (!viewer) return json({ ok: false, error: "LOGIN_REQUIRED" }, 401);

    const body = await request.json().catch(() => null);
    const id = String(body?.id ?? "");
    const removed = await deleteReview(id, viewer.id, viewer.isAdmin);
    if (removed && viewer.isAdmin) {
      await prisma.adminAuditLog.create({
        data: {
          adminId: viewer.id,
          action: "USER_REVIEW_DELETED",
          targetType: "NgUserReview",
          targetId: id,
          reason: "한줄평 삭제",
        },
      });
    }
    return json({ ok: true, removed });
  } catch (error) {
    console.error("REVIEW_DELETE", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "SERVER_ERROR" }, 500);
  }
}
