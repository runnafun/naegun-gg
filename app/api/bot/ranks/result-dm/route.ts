import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { isValidBotRequest } from "@/app/lib/bot-auth";

export const dynamic = "force-dynamic";

type ParticipantResult = {
  userId?: string;
  discordUserId?: string;
  win?: boolean;
  oldScore?: number;
  newScore?: number;
  usedTicket?: boolean;
  earnedTicket?: number;
  progress?: number;
  tickets?: number;
  coins?: number;
  isMvp?: boolean;
  isAce?: boolean;
  halloweenBoxes?: number;
};
type Settlement = {
  code?: string;
  wins?: { A?: number; B?: number };
  participants?: ParticipantResult[];
};
type Receipt = { settlementLogId?: string; userId?: string };

function objectOrNull<T>(value: unknown): T | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as T;
}
function unauthorized() {
  return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
}
function deliveredKey(settlementLogId: string, userId: string) {
  return `${settlementLogId}:${userId}`;
}

// 완료된 정산 로그를 읽기만 함. 실제 보상/랭크 계산은 절대 재실행하지 않음.
export async function GET(request: NextRequest) {
 if(!isValidBotRequest(request))return unauthorized();
 try {
  // Filter delivered and deferred recipients BEFORE limiting: blocked DMs cannot
  // permanently fill the first page. Do not truncate the settlement history first.
  const rows=await prisma.$queryRaw<{settlementLogId:string;code:string;wins:unknown;participant:ParticipantResult}[]>`
   SELECT l."id" AS "settlementLogId",l."afterData"->>'code' AS "code",l."afterData"->'wins' AS "wins",p AS "participant"
   FROM "AdminAuditLog" l
   CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l."afterData"->'participants')='array' THEN l."afterData"->'participants' ELSE '[]'::jsonb END) p
   LEFT JOIN "NgDiscordDelivery" d ON d."key"=l."id"||':'||(p->>'userId')
   WHERE l."action"='RANKED_SETTLED' AND l."targetType"='Scrim'
   AND l."afterData"->>'code' ~ '^R[0-9]+$'
   AND p->>'userId' IS NOT NULL AND p->>'discordUserId' IS NOT NULL
   AND d."sentAt" IS NULL AND (d."nextAttempt" IS NULL OR d."nextAttempt"<=NOW())
   AND NOT EXISTS(SELECT 1 FROM "AdminAuditLog" a WHERE a."action"='RANKED_RESULT_DM_SENT' AND a."targetType"='Scrim'
    AND a."afterData"->>'settlementLogId'=l."id" AND a."afterData"->>'userId'=p->>'userId')
   ORDER BY COALESCE(d."nextAttempt",l."createdAt"),l."id",p->>'userId' LIMIT 30`;
  return NextResponse.json({ok:true,updates:rows.map(r=>({...r.participant,settlementLogId:r.settlementLogId,code:r.code,wins:r.wins}))},{headers:{'Cache-Control':'no-store'}});
 }catch(e){console.error('RANK_RESULT_DM_LIST',e);return NextResponse.json({error:'DM_LIST_FAILED'},{status:500})}
}

// 디스코드가 개인 DM 발송에 성공한 이후에만 호출됨. 보상 재지급 없이 발송 기록만 저장.
export async function POST(request: NextRequest) {
  if (!isValidBotRequest(request)) return unauthorized();
  let body: { settlementLogId?: string; userId?: string; discordUserId?: string; failed?:boolean; errorCode?:string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
  }
  const { settlementLogId, userId, discordUserId } = body;
  if (typeof settlementLogId !== "string" || typeof userId !== "string" || typeof discordUserId !== "string" ||
      !settlementLogId || !userId || !discordUserId) {
    return NextResponse.json({ ok: false, error: "INVALID_ACK" }, { status: 400 });
  }
  try {
    const log = await prisma.adminAuditLog.findFirst({
      where: { id: settlementLogId, action: "RANKED_SETTLED", targetType: "Scrim" },
      select: { targetId: true, afterData: true },
    });
    const settlement = objectOrNull<Settlement>(log?.afterData);
    if (!log || !log.targetId || !Array.isArray(settlement?.participants) ||
        !settlement.participants.some((p) => p.userId === userId && p.discordUserId === discordUserId)) {
      return NextResponse.json({ ok: false, error: "UNKNOWN_SETTLEMENT_MEMBER" }, { status: 404 });
    }
    const key=deliveredKey(settlementLogId,userId);
    if(body.failed===true){
      const code=String(body.errorCode??'UNKNOWN').slice(0,40);
      // Discord privacy/blocked DMs retry every six hours, transient errors back off.
      const blocked=code==='50007';
      await prisma.$executeRaw`INSERT INTO "NgDiscordDelivery"("key","attempts","nextAttempt","errorCode")
       VALUES (${key},1,NOW()+(${blocked?21600:60}*INTERVAL '1 second'),${code})
       ON CONFLICT("key") DO UPDATE SET "attempts"="NgDiscordDelivery"."attempts"+1,
       "nextAttempt"=NOW()+(CASE WHEN ${blocked} THEN 21600 ELSE LEAST(3600,60*power(2,LEAST("NgDiscordDelivery"."attempts",6))) END*INTERVAL '1 second'),
       "errorCode"=${code},"updatedAt"=NOW() WHERE "NgDiscordDelivery"."sentAt" IS NULL`;
      return NextResponse.json({ok:true,deferred:true});
    }
    await prisma.$executeRaw`INSERT INTO "NgDiscordDelivery"("key","sentAt") VALUES (${key},NOW())
     ON CONFLICT("key") DO UPDATE SET "sentAt"=NOW(),"errorCode"=NULL,"updatedAt"=NOW()`;
    const past = await prisma.adminAuditLog.findMany({
      where: { action: "RANKED_RESULT_DM_SENT", targetType: "Scrim", targetId: log.targetId },
      select: { afterData: true },
      take: 500,
    });
    if (past.some((r) => {
      const sent = objectOrNull<Receipt>(r.afterData);
      return sent?.settlementLogId === settlementLogId && sent?.userId === userId;
    })) {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    await prisma.adminAuditLog.create({
      data: {
        action: "RANKED_RESULT_DM_SENT",
        targetType: "Scrim",
        targetId: log.targetId,
        reason: "Discord ranked BO3 settlement DM delivered",
        afterData: { settlementLogId, userId, discordUserId },
      },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("RANK_RESULT_DM_ACK", error);
    return NextResponse.json({ ok: false, error: "DM_ACK_FAILED" }, { status: 500 });
  }
}
