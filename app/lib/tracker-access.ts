import { verifyTrackerRequest } from "@/app/lib/tracker-desktop-auth";
import crypto from "node:crypto";
import { prisma } from "@/app/lib/prisma";
import { aliasHash, loadSubAccounts } from "@/app/lib/sub-account";

export function trackerDigest(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export async function trackerAuthorized(request: Request, scrimId: string) {
  return verifyTrackerRequest(request, scrimId);
}

export function normalizeRiotId(value: string) {
  return value.normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, "");
}

export async function loadTrackerScrim(code: string) {
  const scrim = await prisma.scrim.findUnique({
    where: { code },
    include: { participants: { where: { status: "CONFIRMED" }, include: {
      user: { include: { riotAccount: true, discordAccount: true } },
    } } },
  });
  if (!scrim || scrim.type !== "RANKED" || scrim.status !== "IN_PROGRESS") return null;
  if (scrim.participants.length !== 10 || scrim.participants.some(p => !p.team || !p.user.riotAccount)) return null;
  const blue = scrim.participants.filter(p => p.team === "A");
  const red = scrim.participants.filter(p => p.team === "B");
  if (blue.length !== 5 || red.length !== 5) return null;
  return scrim;
}

export async function getTrackerRoster(scrim: NonNullable<Awaited<ReturnType<typeof loadTrackerScrim>>>) {
  // 확정된 팀 명단만 제공한다. 실제 라인은 팀원들이 자유롭게 정한다.
  // 부계정이 있는 참가자는 이름 대신 해시(altHashes)만 내려준다. 트래커 v0.7.0+ 가 게임 속 이름과 대조한다.
  const subs = await loadSubAccounts(scrim.participants.map(p => p.userId));
  return scrim.participants.map(p => {
    const sub = subs.get(p.userId);
    return {
      riotId: `${p.user.riotAccount!.gameName}#${p.user.riotAccount!.tagLine}`,
      team: p.team!,
      ...(sub ? { altHashes: [aliasHash(scrim.code, `${sub.gameName}#${sub.tagLine}`)] } : {}),
    };
  }).sort((a, b) => a.team.localeCompare(b.team) || a.riotId.localeCompare(b.riotId));
}

export type TrackerIdentity = { userId: string; team: string; riotId: string; viaSubAccount: boolean };

// 결과 접수용: 게임 속 Riot ID(본계정 또는 부계정) → 회원.
// riotId 는 항상 본계정 이름이다. 저장·정산·화면 표시는 이 값만 쓴다.
export async function getTrackerIdentities(scrim: NonNullable<Awaited<ReturnType<typeof loadTrackerScrim>>>) {
  const subs = await loadSubAccounts(scrim.participants.map(p => p.userId));
  const identities = new Map<string, TrackerIdentity>();
  for (const p of scrim.participants) {
    const riotId = `${p.user.riotAccount!.gameName}#${p.user.riotAccount!.tagLine}`;
    identities.set(normalizeRiotId(riotId), { userId: p.userId, team: p.team!, riotId, viaSubAccount: false });
  }
  for (const p of scrim.participants) {
    const sub = subs.get(p.userId);
    if (!sub) continue;
    const key = normalizeRiotId(`${sub.gameName}#${sub.tagLine}`);
    if (identities.has(key)) continue; // 본계정 이름이 우선
    identities.set(key, {
      userId: p.userId, team: p.team!,
      riotId: `${p.user.riotAccount!.gameName}#${p.user.riotAccount!.tagLine}`,
      viaSubAccount: true,
    });
  }
  return identities;
}
