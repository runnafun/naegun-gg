import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAdmin } from "@/app/lib/admin-auth";

export const dynamic = "force-dynamic";
const error = (message: string, status: number) => NextResponse.json({ ok: false, error: message }, { status });
type Params = { params: Promise<{ code: string }> };

async function getScrim(code: string) {
  return prisma.scrim.findUnique({
    where: { code },
    include: {
      participants: {
        where: { status: { in: ["CONFIRMED", "WAITING"] } },
        include: { user: { include: { discordAccount: true, riotAccount: true } } },
        orderBy: { joinedAt: "asc" },
      },
    },
  });
}

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return error("관리자 로그인 필요", auth.status);
  const code = (await params).code.trim().toUpperCase();
  if (!/^R\d{3,}$/.test(code)) return error("랭크 내전 코드만 지원합니다.", 400);
  const scrim = await getScrim(code);
  if (!scrim || scrim.type !== "RANKED") return error("랭크 내전을 찾을 수 없습니다.", 404);
  const query = request.nextUrl.searchParams.get("search")?.trim().slice(0, 60) ?? "";
  if (query) {
    if (query.length < 2) return NextResponse.json({ ok: true, candidates: [] });
    const riotName = query.includes("#") ? query.split("#")[0].trim() : query;
    const riotTag = query.includes("#") ? query.split("#")[1].trim().toLowerCase() : "";
    const accounts = await prisma.discordAccount.findMany({
      where: {
        user: { is: { status: "ACTIVE", riotAccount: { isNot: null } } },
        OR: [
          { username: { contains: query, mode: "insensitive" } },
          { globalName: { contains: query, mode: "insensitive" } },
          { discordUserId: { contains: query } },
          { user: { is: { riotAccount: { is: { gameName: { contains: riotName, mode: "insensitive" } } } } } },
        ],
      },
      include: { user: { include: { riotAccount: true } } },
      take: 20,
    });
    return NextResponse.json({ ok: true, candidates: accounts.filter(a => a.user.riotAccount && (!riotTag || a.user.riotAccount.tagLine.toLowerCase().includes(riotTag))).map(a => ({
      discordUserId: a.discordUserId,
      name: a.globalName ?? a.username,
      username: a.username,
      riotId: `${a.user.riotAccount!.gameName}#${a.user.riotAccount!.tagLine}`,
    })) });
  }

  const [snapshot, removalLogs] = await Promise.all([
    prisma.adminAuditLog.findFirst({ where: { targetType: "Scrim", targetId: scrim.id, action: "RANKED_BOT_ROSTER_SNAPSHOT" }, orderBy: { createdAt: "desc" } }),
    prisma.adminAuditLog.findMany({ where: { targetType: "Scrim", targetId: scrim.id, action:{in:["RANKED_ADMIN_PARTICIPANT_REMOVED","RANKED_ADMIN_PARTICIPANT_ADD_REQUESTED","RANKED_ADMIN_PARTICIPANT_ADDED","RANKED_ADMIN_PARTICIPANT_ADD_FAILED"]} },orderBy:[{createdAt:"asc"},{id:"asc"}], select: {action:true, afterData: true } }),
  ]);
  const states=new Map<string,string>(); for(const l of removalLogs){const id=(l.afterData as {discordUserId?:string}|null)?.discordUserId;if(id)states.set(id,l.action);} const removed=new Set([...states].filter(([,v])=>v==="RANKED_ADMIN_PARTICIPANT_REMOVED").map(([id])=>id));
  const members = new Map<string, { discordUserId: string; name: string; status: string; rdsStatus: string | null; botStatus: string | null; removed: boolean }>();
  for (const p of scrim.participants) {
    const uid = p.user.discordAccount?.discordUserId;
    if (!uid) continue;
    members.set(uid, { discordUserId: uid, name: p.user.riotAccount ? `${p.user.riotAccount.gameName}#${p.user.riotAccount.tagLine}` : p.user.discordAccount?.globalName ?? p.user.discordAccount?.username ?? uid, status: p.status, rdsStatus: p.status, botStatus: null, removed: removed.has(uid) });
  }
  const data = snapshot?.afterData as { members?: { discordUserId?: string; gameName?: string; tagLine?: string; status?: string }[] } | null;
  for (const p of Array.isArray(data?.members) ? data.members : []) {
    const uid = p.discordUserId;
    if (typeof uid !== "string") continue;
    const status = String(p.status ?? "UNKNOWN").toUpperCase();
    const name = p.gameName ? `${p.gameName}${p.tagLine ? `#${p.tagLine}` : ""}` : uid;
    const prior = members.get(uid);
    if (prior) { prior.botStatus = status; prior.removed = removed.has(uid); }
    else members.set(uid, { discordUserId: uid, name, status, rdsStatus: null, botStatus: status, removed: removed.has(uid) });
  }
  const actionLogs = await prisma.adminAuditLog.findMany({
    where: { targetType: "Scrim", targetId: scrim.id, action: { in: [
      "RANKED_ADMIN_PARTICIPANT_ADD_REQUESTED", "RANKED_ADMIN_PARTICIPANT_ADDED", "RANKED_ADMIN_PARTICIPANT_ADD_FAILED",
    ] } },
    select: { action: true, afterData: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const pendingStates = new Map<string, { discordUserId: string; status: string; error?: string }>();
  for (const log of actionLogs) {
    const data = log.afterData as { discordUserId?: string; error?: string } | null;
    if (data?.discordUserId) pendingStates.set(data.discordUserId, {
      discordUserId: data.discordUserId,
      status: log.action === "RANKED_ADMIN_PARTICIPANT_ADD_REQUESTED" ? "PENDING" :
        log.action === "RANKED_ADMIN_PARTICIPANT_ADDED" ? "DONE" : "FAILED",
      ...(data.error ? { error: data.error } : {}),
    });
  }
  const addRequests = [...pendingStates.values()].filter(s => s.status !== "DONE");
  const rows = [...members.values()];
  return NextResponse.json({
    ok: true, code, status: scrim.status,
    editable: ["OPEN", "CLOSED", "TEAM_SELECTION"].includes(scrim.status),
    snapshotAt: snapshot?.createdAt ?? null,
    confirmedRds: scrim.participants.filter(p => p.status === "CONFIRMED").length,
    confirmedBot: rows.filter(p => p.botStatus === "CONFIRMED" && !p.removed).length,
    participants: rows, addRequests,
  });
}

export async function POST(request: NextRequest, { params }: Params) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return error("관리자 로그인 필요", auth.status);
  const code = (await params).code.trim().toUpperCase();
  if (!/^R\d{3,}$/.test(code)) return error("랭크 내전 코드만 지원합니다.", 400);
  let body: { discordUserId?: string; action?: "ADD" | "REMOVE" };
  try { body = await request.json(); } catch { return error("올바르지 않은 요청", 400); }
  const discordUserId = String(body.discordUserId ?? "");
  if (!/^\d{15,21}$/.test(discordUserId)) return error("잘못된 Discord ID", 400);
  const scrim = await getScrim(code);
  if (!scrim || scrim.type !== "RANKED") return error("랭크 내전을 찾을 수 없습니다.", 404);
  if (!["OPEN", "CLOSED", "TEAM_SELECTION"].includes(scrim.status)) return error("팀 확정 또는 경기 시작 후에는 참가자를 변경할 수 없습니다.", 409);

  if (body.action === "ADD") {
    // 사용자 계정은 관리자가 직접 생성하지 않는다. Discord 가입 여부는 봇이 서버에서 재검증한다.
    const account = await prisma.discordAccount.findUnique({
      where: { discordUserId }, include: { user: { include: { riotAccount: true } } },
    });
    if (!account?.user || account.user.status !== "ACTIVE" || !account.user.riotAccount?.puuid) {
      return error("내전.GG에 정상 등록된 Discord/Riot 계정만 추가할 수 있습니다.", 409);
    }
    const active = await prisma.scrimParticipant.findUnique({
      where: { scrimId_userId: { scrimId: scrim.id, userId: account.userId } },
      select: { status: true },
    });
    if (active && ["CONFIRMED", "WAITING"].includes(active.status)) return error("이미 참가/대기 명단에 등록된 회원입니다.", 409);
    const logs = await prisma.adminAuditLog.findMany({
      where: { targetType: "Scrim", targetId: scrim.id, action: { in: [
        "RANKED_ADMIN_PARTICIPANT_REMOVED", "RANKED_ADMIN_PARTICIPANT_ADD_REQUESTED",
        "RANKED_ADMIN_PARTICIPANT_ADDED", "RANKED_ADMIN_PARTICIPANT_ADD_FAILED",
      ] } }, select: { action: true, afterData: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const history = logs.filter(l => (l.afterData as { discordUserId?: string } | null)?.discordUserId === discordUserId);
    const last = history.at(-1)?.action;
    if (last === "RANKED_ADMIN_PARTICIPANT_ADD_REQUESTED") return NextResponse.json({ ok: true, alreadyPending: true });
    if (last === "RANKED_ADMIN_PARTICIPANT_ADDED") return error("이미 추가된 사용자입니다. 봇 동기화를 확인해 주세요.", 409);
    await prisma.adminAuditLog.create({ data: {
      adminId: auth.user?.id ?? null,
      action: "RANKED_ADMIN_PARTICIPANT_ADD_REQUESTED", targetType: "Scrim", targetId: scrim.id,
      reason: "관리자 Discord 서버 회원 참가 추가 요청",
      afterData: { code, discordUserId },
    } });
    return NextResponse.json({ ok: true, code, message: "추가 요청 완료. 봇이 서버 멤버 및 Riot 계정을 확인한 뒤 명단에 반영합니다." });
  }
  if (body.action && body.action !== "REMOVE") return error("잘못된 작업", 400);

  const [existing, previous, snapshot] = await Promise.all([
    prisma.scrimParticipant.findFirst({ where: { scrimId: scrim.id, user: { discordAccount: { is: { discordUserId } } }, status: { in: ["CONFIRMED", "WAITING"] } }, select: { id: true } }),
    prisma.adminAuditLog.findFirst({ where: { action:{in:["RANKED_ADMIN_PARTICIPANT_REMOVED","RANKED_ADMIN_PARTICIPANT_ADD_REQUESTED","RANKED_ADMIN_PARTICIPANT_ADDED","RANKED_ADMIN_PARTICIPANT_ADD_FAILED"]}, targetType: "Scrim", targetId: scrim.id, afterData: { path: ["discordUserId"], equals: discordUserId } },orderBy:[{createdAt:"desc"},{id:"desc"}] }),
    prisma.adminAuditLog.findFirst({ where: { action: "RANKED_BOT_ROSTER_SNAPSHOT", targetType: "Scrim", targetId: scrim.id }, orderBy: { createdAt: "desc" } }),
  ]);
  if (previous?.action==="RANKED_ADMIN_PARTICIPANT_REMOVED") return NextResponse.json({ ok: true, alreadyRemoved: true });
  const botData = snapshot?.afterData as { members?: { discordUserId?: string }[] } | null;
  const foundInBot = Array.isArray(botData?.members) && botData.members.some(p => p.discordUserId === discordUserId);
  if (!existing && !foundInBot) return error("참가자 명단에서 사용자를 찾지 못했습니다. 봇 동기화 후 새로고침하세요.", 404);
  try {
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Scrim" WHERE id=${scrim.id} FOR UPDATE`;
      const latest = await tx.scrim.findUnique({ where: { id: scrim.id }, select: { status: true } });
      if (!latest || !["OPEN", "CLOSED", "TEAM_SELECTION"].includes(latest.status)) throw new Error("SCRIM_STATE_CHANGED");
      const removedConfirmed=await tx.scrimParticipant.findFirst({where:{scrimId:scrim.id,status:"CONFIRMED",user:{discordAccount:{is:{discordUserId}}}},select:{id:true}});
      if (removedConfirmed && ["CLOSED","TEAM_SELECTION"].includes(latest.status)) {const changed=await tx.$executeRaw`UPDATE "NgTeamDraft" SET state=state || '{"rosterDirty":true}'::jsonb,"updatedAt"=NOW() WHERE code=${code}`;
        if(changed)await tx.scrimParticipant.updateMany({where:{scrimId:scrim.id,team:{not:null}},data:{team:null}});}
      await tx.scrimParticipant.updateMany({
        where: { scrimId: scrim.id, user: { discordAccount: { is: { discordUserId } } }, status: { in: ["CONFIRMED", "WAITING"] } },
        data: { status: "REMOVED", team: null },
      });
      await tx.adminAuditLog.create({ data: {
        adminId: auth.user?.id ?? null,
        action: "RANKED_ADMIN_PARTICIPANT_REMOVED", targetType: "Scrim", targetId: scrim.id,
        reason: "관리자 참가자 수동 제외", afterData: { discordUserId, code },
      } });
    });
    return NextResponse.json({ ok: true, code, removedDiscordUserId: discordUserId, message: "제외 처리됨. 봇 모집글은 다음 동기화 때 갱신됩니다." });
  } catch (e) {
    console.error("RANKED_ADMIN_ROSTER_REMOVE_FAILED", code, e);
    return error("참가자 제외 실패. 로그를 확인해 주세요.", 409);
  }
}
