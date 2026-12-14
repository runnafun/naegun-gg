/**
 * 회원 별점 + 한줄평 (NGG_RATING_V2). 두 기능은 서로 별개다.
 *
 * [별점] 철저히 익명
 * - 1~5점, 같이 한 내전 1건당 상대 1명에게 1번 (다시 저장하면 수정)
 * - DB에는 "누가 줬는지"를 저장하지 않는다. 중복 방지를 위해
 *   (준 사람·받은 사람·내전)을 서버 비밀키로 섞은 되돌릴 수 없는 값(raterKey)만 남긴다.
 *   어느 내전에서 받은 별점인지, 언제 받았는지도 저장하지 않는다.
 *
 * [한줄평] 작성자 공개
 * - 내전을 한 번이라도 같이 한 회원에게 1인 1개 (다시 저장하면 수정)
 *
 * "같이 한 내전" = 두 사람 모두 확정 참가자이고,
 *   랭크 내전: 진행 중이거나 종료된 내전
 *   일반 내전: 모집이 마감되고 30분이 지난 내전 (취소된 내전 제외)
 *
 * 테이블이 아직 없으면 조회는 "평가 없음"으로 동작한다.
 */
import crypto from "node:crypto";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/app/lib/prisma";

export const REVIEW_MAX = 60;
export const RATING_SCRIM_LIST_LIMIT = 30;

export type RatingSummary = { average: number; count: number };

export type ProfileReview = {
  id: string;
  comment: string;
  date: string;
  authorGameName: string;
  authorTagLine: string;
  authorIconId: number | null;
  /** 작성자가 장착한 프로필 테두리 (없으면 null) */
  authorFrameSku: string | null;
};

export type SharedScrim = {
  code: string;
  type: "NORMAL" | "RANKED";
  date: string;
  sameTeam: boolean | null;
  myStars: number | null;
};

export type ScrimRatingTarget = {
  gameName: string;
  tagLine: string;
  sameTeam: boolean | null;
  myStars: number | null;
};

const EMPTY: RatingSummary = { average: 0, count: 0 };

export class RatingError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

/** 화면 표시용 평균 (소수 첫째 자리) */
export function ratingText(summary: RatingSummary | null | undefined): string {
  return summary && summary.count > 0 ? summary.average.toFixed(1) : "";
}

export function cleanComment(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return Array.from(text).slice(0, REVIEW_MAX).join("");
}

export function parseStars(input: unknown): number | null {
  const n = Number(input);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/** 별점 중복 방지용 익명 키. 이 값으로 준 사람을 되찾을 수 없다. */
export function raterKey(raterId: string, targetId: string, scrimId: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET missing");
  return crypto
    .createHmac("sha256", secret)
    .update(`star:${raterId}:${targetId}:${scrimId}`)
    .digest("hex");
}

function kstDate(value: Date | string | null | undefined): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/* ==================================================
   별점
================================================== */

/** 여러 회원의 별점 평균. 실패하면 빈 결과(평가 없음)로 처리한다. */
export async function getRatingSummaries(
  userIds: (string | null | undefined)[],
): Promise<Map<string, RatingSummary>> {
  const result = new Map<string, RatingSummary>();
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (!ids.length) return result;
  try {
    const rows = await prisma.$queryRaw<
      { targetId: string; average: number; count: number }[]
    >`SELECT "targetId", AVG("stars")::float8 AS average, COUNT(*)::int AS count
      FROM "NgStarRating"
      WHERE "targetId" IN (${Prisma.join(ids)})
      GROUP BY "targetId"`;
    for (const row of rows) {
      result.set(row.targetId, {
        average: Math.round(Number(row.average) * 10) / 10,
        count: Number(row.count),
      });
    }
  } catch (error) {
    console.error("RATING_SUMMARY", error instanceof Error ? error.message : error);
  }
  return result;
}

export async function getRatingSummary(userId: string): Promise<RatingSummary> {
  return (await getRatingSummaries([userId])).get(userId) ?? EMPTY;
}

/** 내가 준 별점 조회 (익명 키로만 찾는다) */
async function myStarsByKey(keys: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (!keys.length) return result;
  const rows = await prisma.$queryRaw<{ raterKey: string; stars: number }[]>`
    SELECT "raterKey", "stars" FROM "NgStarRating" WHERE "raterKey" IN (${Prisma.join(keys)})`;
  for (const row of rows) result.set(row.raterKey, Number(row.stars));
  return result;
}

type SharedRow = {
  id: string;
  code: string;
  type: "NORMAL" | "RANKED";
  playedAt: Date;
  myTeam: string | null;
  targetTeam: string | null;
};

async function sharedRows(viewerId: string, targetId: string, code?: string): Promise<SharedRow[]> {
  if (!viewerId || !targetId || viewerId === targetId) return [];
  const onlyCode = code ?? null;
  return prisma.$queryRaw<SharedRow[]>`
    SELECT s."id", s."code", s."type"::text AS "type",
           COALESCE(s."finishedAt", s."closedAt", s."startAt") AS "playedAt",
           a."team"::text AS "myTeam", b."team"::text AS "targetTeam"
    FROM "ScrimParticipant" a
    JOIN "ScrimParticipant" b ON b."scrimId" = a."scrimId"
    JOIN "Scrim" s ON s."id" = a."scrimId"
    WHERE a."userId" = ${viewerId} AND b."userId" = ${targetId}
      AND a."status"::text = 'CONFIRMED' AND b."status"::text = 'CONFIRMED'
      AND s."status"::text <> 'CANCELLED'
      AND (
        (s."type"::text = 'RANKED' AND s."status"::text IN ('IN_PROGRESS','FINISHED'))
        OR (s."type"::text = 'NORMAL' AND s."closedAt" IS NOT NULL
            AND s."closedAt" < (NOW() AT TIME ZONE 'UTC') - INTERVAL '30 minutes')
      )
      AND (${onlyCode}::text IS NULL OR s."code" = ${onlyCode}::text)
    ORDER BY "playedAt" DESC
    LIMIT ${RATING_SCRIM_LIST_LIMIT}`;
}

/** 두 회원이 내전을 같이 한 적이 있는지 */
export async function hasPlayedTogether(viewerId: string, targetId: string): Promise<boolean> {
  return (await sharedRows(viewerId, targetId)).length > 0;
}

/** 두 회원이 같이 한 내전 목록 (최신순) + 내가 준 별점 */
export async function getSharedScrims(viewerId: string, targetId: string): Promise<SharedScrim[]> {
  const rows = await sharedRows(viewerId, targetId);
  const mine = await myStarsByKey(rows.map((row) => raterKey(viewerId, targetId, row.id)));
  return rows.map((row) => ({
    code: row.code,
    type: row.type,
    date: kstDate(row.playedAt),
    sameTeam: row.myTeam && row.targetTeam ? row.myTeam === row.targetTeam : null,
    myStars: mine.get(raterKey(viewerId, targetId, row.id)) ?? null,
  }));
}

/** 별점 저장(이미 있으면 수정). 같이 한 내전이 아니면 NOT_PLAYED_TOGETHER. */
export async function saveRating(input: {
  raterId: string;
  targetId: string;
  code: string;
  stars: number;
}): Promise<RatingSummary> {
  if (input.raterId === input.targetId) throw new RatingError("SELF_RATING");
  const scrim = (await sharedRows(input.raterId, input.targetId, input.code))[0];
  if (!scrim) throw new RatingError("NOT_PLAYED_TOGETHER");

  const key = raterKey(input.raterId, input.targetId, scrim.id);
  await prisma.$executeRaw`
    INSERT INTO "NgStarRating" ("raterKey","targetId","stars")
    VALUES (${key}, ${input.targetId}, ${input.stars})
    ON CONFLICT ("raterKey") DO UPDATE SET "stars" = EXCLUDED."stars"`;

  return getRatingSummary(input.targetId);
}

/**
 * 내전정보 화면용: 이 내전에서 내가 별점을 줄 수 있는 상대 목록.
 * 참가자가 아니거나 아직 평가할 수 없는 내전이면 null.
 */
export async function getScrimRatingTargets(
  viewerId: string,
  code: string,
): Promise<ScrimRatingTarget[] | null> {
  const rows = await prisma.$queryRaw<
    {
      scrimId: string;
      targetId: string;
      gameName: string;
      tagLine: string;
      myTeam: string | null;
      targetTeam: string | null;
    }[]
  >`
    SELECT s."id" AS "scrimId", b."userId" AS "targetId", ra."gameName", ra."tagLine",
           a."team"::text AS "myTeam", b."team"::text AS "targetTeam"
    FROM "Scrim" s
    JOIN "ScrimParticipant" a ON a."scrimId" = s."id" AND a."userId" = ${viewerId}
    JOIN "ScrimParticipant" b ON b."scrimId" = s."id" AND b."userId" <> a."userId"
    JOIN "RiotAccount" ra ON ra."userId" = b."userId"
    WHERE s."code" = ${code}
      AND a."status"::text = 'CONFIRMED' AND b."status"::text = 'CONFIRMED'
      AND s."status"::text <> 'CANCELLED'
      AND (
        (s."type"::text = 'RANKED' AND s."status"::text IN ('IN_PROGRESS','FINISHED'))
        OR (s."type"::text = 'NORMAL' AND s."closedAt" IS NOT NULL
            AND s."closedAt" < (NOW() AT TIME ZONE 'UTC') - INTERVAL '30 minutes')
      )
    ORDER BY (a."team" IS NOT DISTINCT FROM b."team") DESC, b."joinedAt" ASC`;

  if (!rows.length) return null;
  const mine = await myStarsByKey(rows.map((row) => raterKey(viewerId, row.targetId, row.scrimId)));
  return rows.map((row) => ({
    gameName: row.gameName,
    tagLine: row.tagLine,
    sameTeam: row.myTeam && row.targetTeam ? row.myTeam === row.targetTeam : null,
    myStars: mine.get(raterKey(viewerId, row.targetId, row.scrimId)) ?? null,
  }));
}

/* ==================================================
   한줄평
================================================== */

/** 프로필 화면용: 별점 평균 + 최근 한줄평 */
export async function getProfileRating(
  puuid: string,
  reviewLimit = 30,
): Promise<{ summary: RatingSummary; reviews: ProfileReview[] }> {
  try {
    const account = await prisma.riotAccount.findUnique({
      where: { puuid },
      select: { userId: true },
    });
    if (!account) return { summary: EMPTY, reviews: [] };

    const summary = await getRatingSummary(account.userId);
    let reviews: ProfileReview[] = [];
    try {
      const rows = await prisma.$queryRaw<
        {
          id: bigint;
          comment: string;
          updatedAt: Date;
          gameName: string;
          tagLine: string;
          profileIconId: number | null;
          frameSku: string | null;
        }[]
      >`SELECT r."id", r."comment", r."updatedAt", ra."gameName", ra."tagLine",
               ra."profileIconId", st."frameSku"
        FROM "NgUserReview" r
        JOIN "RiotAccount" ra ON ra."userId" = r."authorId"
        LEFT JOIN "NgShopStyle" st ON st."userId" = r."authorId"
        WHERE r."targetId" = ${account.userId}
        ORDER BY r."updatedAt" DESC
        LIMIT ${Math.min(Math.max(reviewLimit, 1), 50)}`;
      reviews = rows.map((row) => ({
        id: String(row.id),
        comment: row.comment,
        date: kstDate(row.updatedAt),
        authorGameName: row.gameName,
        authorTagLine: row.tagLine,
        authorIconId: row.profileIconId === null ? null : Number(row.profileIconId),
        authorFrameSku: row.frameSku ?? null,
      }));
    } catch (error) {
      console.error("REVIEW_LIST", error instanceof Error ? error.message : error);
    }
    return { summary, reviews };
  } catch (error) {
    console.error("RATING_PROFILE", error instanceof Error ? error.message : error);
    return { summary: EMPTY, reviews: [] };
  }
}

/** 내가 이 회원에게 쓴 한줄평 */
export async function getMyReview(
  authorId: string,
  targetId: string,
): Promise<{ id: string; comment: string } | null> {
  const rows = await prisma.$queryRaw<{ id: bigint; comment: string }[]>`
    SELECT "id", "comment" FROM "NgUserReview"
    WHERE "authorId" = ${authorId} AND "targetId" = ${targetId}`;
  return rows[0] ? { id: String(rows[0].id), comment: rows[0].comment } : null;
}

/** 한줄평 저장(이미 있으면 수정). 내전을 같이 한 적이 없으면 NOT_PLAYED_TOGETHER. */
export async function saveReview(input: {
  authorId: string;
  targetId: string;
  comment: string;
}): Promise<void> {
  if (input.authorId === input.targetId) throw new RatingError("SELF_RATING");
  if (!(await hasPlayedTogether(input.authorId, input.targetId))) {
    throw new RatingError("NOT_PLAYED_TOGETHER");
  }
  await prisma.$executeRaw`
    INSERT INTO "NgUserReview" ("authorId","targetId","comment")
    VALUES (${input.authorId}, ${input.targetId}, ${input.comment})
    ON CONFLICT ("authorId","targetId")
    DO UPDATE SET "comment" = EXCLUDED."comment", "updatedAt" = NOW()`;
}

/** 한줄평 삭제: 작성자 본인 또는 관리자 */
export async function deleteReview(id: string, viewerId: string, isAdmin: boolean): Promise<boolean> {
  if (!/^\d{1,18}$/.test(id)) return false;
  const count = isAdmin
    ? await prisma.$executeRaw`DELETE FROM "NgUserReview" WHERE "id" = ${BigInt(id)}`
    : await prisma.$executeRaw`DELETE FROM "NgUserReview" WHERE "id" = ${BigInt(id)} AND "authorId" = ${viewerId}`;
  return count > 0;
}
