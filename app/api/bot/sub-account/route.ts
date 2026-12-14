import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { isValidBotRequest } from "@/app/lib/bot-auth";
import {
  SUB_ACCOUNT_CHANGE_COOLDOWN_MS,
  findSubAccountByPuuid,
  findSubAccountByUserId,
} from "@/app/lib/sub-account";

export const dynamic = "force-dynamic";

/*
 * 부계정 등록 (디스코드 봇 전용)
 *
 * - 본계정 등록을 마친 ACTIVE 회원만, 1개까지.
 * - 누군가의 본계정/부계정으로 이미 쓰이는 Riot 계정은 등록할 수 없다.
 * - 같은 PUUID 재등록은 닉네임 변경 반영으로 보고 항상 허용한다.
 * - 다른 Riot 계정으로 교체는 30일에 1회.
 * - 부계정 이름은 이 테이블에만 저장한다. 기록(AdminAuditLog)에도 남기지 않는다.
 */

const fail = (error: string, message: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error, message, ...extra }, { status });

async function loadMember(discordUserId: string) {
  return prisma.discordAccount.findUnique({
    where: { discordUserId },
    select: {
      userId: true,
      user: { select: { status: true, riotAccount: { select: { puuid: true, gameName: true, tagLine: true } } } },
    },
  });
}

const publicSub = (sub: { gameName: string; tagLine: string; linkedAt: Date } | null) =>
  sub
    ? {
        gameName: sub.gameName,
        tagLine: sub.tagLine,
        linkedAt: sub.linkedAt,
        nextChangeAt: new Date(new Date(sub.linkedAt).getTime() + SUB_ACCOUNT_CHANGE_COOLDOWN_MS),
      }
    : null;

export async function GET(request: Request) {
  if (!isValidBotRequest(request)) return fail("UNAUTHORIZED", "인증 실패", 401);
  const discordUserId = new URL(request.url).searchParams.get("discordUserId")?.trim();
  if (!discordUserId) return fail("DISCORD_INFO_REQUIRED", "Discord 사용자 정보가 필요합니다.", 400);

  const member = await loadMember(discordUserId);
  const registered = Boolean(member?.user.riotAccount) && member?.user.status === "ACTIVE";
  const sub = member && registered ? await findSubAccountByUserId(member.userId) : null;
  return NextResponse.json(
    { ok: true, registered, subAccount: publicSub(sub) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!isValidBotRequest(request)) return fail("UNAUTHORIZED", "인증 실패", 401);

  let body: { discordUserId?: string; puuid?: string; gameName?: string; tagLine?: string };
  try {
    body = await request.json();
  } catch {
    return fail("INVALID_JSON", "JSON 형식이 올바르지 않습니다.", 400);
  }

  const discordUserId = String(body.discordUserId ?? "").trim();
  const puuid = String(body.puuid ?? "").trim();
  const gameName = String(body.gameName ?? "").trim();
  const tagLine = String(body.tagLine ?? "").trim().replace(/^#/, "");
  if (!discordUserId) return fail("DISCORD_INFO_REQUIRED", "Discord 사용자 정보가 필요합니다.", 400);
  if (!puuid || !gameName || !tagLine || puuid.length > 128 || gameName.length > 32 || tagLine.length > 16) {
    return fail("RIOT_INFO_REQUIRED", "Riot 계정 정보가 올바르지 않습니다.", 400);
  }

  const member = await loadMember(discordUserId);
  if (!member || member.user.status !== "ACTIVE" || !member.user.riotAccount) {
    return fail("MAIN_ACCOUNT_REQUIRED", "본계정 소환사 등록을 먼저 완료해 주세요.", 409);
  }
  const userId = member.userId;
  if (member.user.riotAccount.puuid === puuid) {
    return fail("SAME_AS_MAIN", "본계정과 같은 Riot 계정은 부계정으로 등록할 수 없습니다.", 409);
  }

  // 다른 회원의 본계정 또는 부계정으로 이미 쓰이는 계정인지 확인
  const [mainOwner, subOwner, current] = await Promise.all([
    prisma.riotAccount.findUnique({ where: { puuid }, select: { userId: true } }),
    findSubAccountByPuuid(puuid),
    findSubAccountByUserId(userId),
  ]);
  if (mainOwner || (subOwner && subOwner.userId !== userId)) {
    return fail("RIOT_ACCOUNT_ALREADY_LINKED", "이미 다른 회원이 등록한 Riot 계정입니다.", 409);
  }

  const now = new Date();
  const replacing = Boolean(current && current.puuid !== puuid);
  if (current && replacing) {
    const nextChangeAt = new Date(new Date(current.linkedAt).getTime() + SUB_ACCOUNT_CHANGE_COOLDOWN_MS);
    if (now < nextChangeAt) {
      return fail(
        "SUB_ACCOUNT_CHANGE_COOLDOWN",
        "부계정을 다른 Riot 계정으로 바꾸는 것은 30일에 1회만 가능합니다.",
        409,
        { nextChangeAt },
      );
    }
  }

  try {
    if (!current) {
      await prisma.$executeRaw`
        INSERT INTO "NgSubAccount" ("userId","puuid","gameName","tagLine","linkedAt","updatedAt")
        VALUES (${userId}, ${puuid}, ${gameName}, ${tagLine}, ${now}, ${now})`;
    } else if (replacing) {
      await prisma.$executeRaw`
        UPDATE "NgSubAccount"
        SET "puuid"=${puuid}, "gameName"=${gameName}, "tagLine"=${tagLine}, "linkedAt"=${now}, "updatedAt"=${now}
        WHERE "userId"=${userId}`;
    } else {
      // 같은 계정의 닉네임·태그 변경 반영 (교체 횟수로 세지 않음)
      await prisma.$executeRaw`
        UPDATE "NgSubAccount" SET "gameName"=${gameName}, "tagLine"=${tagLine}, "updatedAt"=${now}
        WHERE "userId"=${userId}`;
    }
  } catch (error) {
    // 동시에 같은 계정을 등록한 경우(UNIQUE 위반) 또는 테이블 미생성
    console.error("SUB_ACCOUNT_SAVE_FAILED", error);
    return fail("SUB_ACCOUNT_SAVE_FAILED", "부계정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.", 409);
  }

  await prisma.adminAuditLog
    .create({
      data: {
        action: !current ? "SUB_ACCOUNT_REGISTERED" : replacing ? "SUB_ACCOUNT_REPLACED" : "SUB_ACCOUNT_RENAMED",
        targetType: "User",
        targetId: userId,
        reason: "회원 부계정 등록",
        afterData: { discordUserId },
      },
    })
    .catch((error) => console.error("SUB_ACCOUNT_AUDIT_FAILED", error));

  const saved = await findSubAccountByUserId(userId);
  return NextResponse.json({
    ok: true,
    result: !current ? "REGISTERED" : replacing ? "REPLACED" : "UPDATED",
    subAccount: publicSub(saved),
  });
}
