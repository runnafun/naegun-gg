/**
 * 부계정 (회원당 1개).
 *
 * - 부계정은 내전 진행(트래커 명단 대조, 결과 접수)에만 쓰인다.
 *   프로필·랭킹·전적 등 사이트 화면에는 어디에도 노출하지 않는다.
 * - 티어평가도, 승패, 점수는 모두 회원(본계정) 기준이다.
 * - 트래커에는 부계정 이름 대신 해시만 내려준다. (트래커 engine.py 의 alias_hash 와 동일해야 한다)
 * - 테이블은 scripts/naegun-sub-account-create-tables.cjs 로 만든다.
 *   테이블이 없거나 조회가 실패하면 "부계정 없음"으로 동작해 기존 기능을 막지 않는다.
 */
import crypto from "node:crypto";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/app/lib/prisma";

export type SubAccountRow = {
  userId: string;
  puuid: string;
  gameName: string;
  tagLine: string;
  linkedAt: Date;
  updatedAt: Date;
};

// 다른 Riot 계정으로 바꾸는 것은 본계정과 같이 30일에 1회.
export const SUB_ACCOUNT_CHANGE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

// 트래커(engine.py alias_norm)와 같은 정규화: NFKC → 소문자 → 공백류 제거
export function aliasNorm(value: string) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    // eslint-disable-next-line no-control-regex
    .replace(/[\s\u0085﻿​-‍\x1c-\x1f]/g, "");
}

// sha256("내전코드:정규화한RiotID"). 내전 코드를 섞어 내전마다 값이 달라지게 한다.
export function aliasHash(code: string, riotId: string) {
  return crypto.createHash("sha256").update(`${code}:${aliasNorm(riotId)}`, "utf8").digest("hex");
}

export async function loadSubAccounts(userIds: string[]) {
  const out = new Map<string, SubAccountRow>();
  const unique = [...new Set(userIds.filter(Boolean))];
  if (!unique.length) return out;
  try {
    const rows = await prisma.$queryRaw<SubAccountRow[]>`
      SELECT "userId","puuid","gameName","tagLine","linkedAt","updatedAt"
      FROM "NgSubAccount" WHERE "userId" IN (${Prisma.join(unique)})`;
    for (const row of rows) out.set(row.userId, row);
  } catch (error) {
    console.error("SUB_ACCOUNT_LOOKUP_FAILED", error);
  }
  return out;
}

export async function findSubAccountByUserId(userId: string) {
  return (await loadSubAccounts([userId])).get(userId) ?? null;
}

export async function findSubAccountByPuuid(puuid: string) {
  try {
    const rows = await prisma.$queryRaw<SubAccountRow[]>`
      SELECT "userId","puuid","gameName","tagLine","linkedAt","updatedAt"
      FROM "NgSubAccount" WHERE "puuid" = ${puuid} LIMIT 1`;
    return rows[0] ?? null;
  } catch (error) {
    console.error("SUB_ACCOUNT_LOOKUP_FAILED", error);
    return null;
  }
}
