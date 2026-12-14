import { prisma } from "@/app/lib/prisma";
import type {
  PublicScrim,
  PublicScrimStatus,
  ScrimListResponse,
} from "./types";

const cutoff=()=>new Date(Date.now()-5*60*60*1000);
const activeStatuses=["OPEN","CLOSED","TEAM_SELECTION","IN_PROGRESS"];
const PUBLIC_STATUSES: PublicScrimStatus[] = [
  "OPEN",
  "CLOSED",
  "TEAM_SELECTION",
  "IN_PROGRESS",
  "FINISHED",
  "CANCELLED",
];

type ListOptions = {
  type?: "NORMAL" | "RANKED";
  status?: PublicScrimStatus;
  activeOnly?: boolean;
  limit?: number;
  includeParticipants?: boolean;
  includeHistory?: boolean;
};

function toPublicScrim(
  scrim: any,
  includeParticipants = false,
): PublicScrim {
  const participants = Array.isArray(scrim.participants)
    ? scrim.participants
    : [];

  const confirmed = participants.filter(
    (p: any) => p.status === "CONFIRMED",
  );

  const waiting = participants.filter(
    (p: any) => p.status === "WAITING",
  );

  return {
    id: scrim.id,
    code: scrim.code,
    type: scrim.type,
    rule: scrim.rule,
    status: scrim.status,
    bestOf: scrim.bestOf,
    startAt: scrim.startAt.toISOString(),
    maxPlayers: scrim.maxPlayers,
    participantCount: confirmed.length,
    waitingCount: waiting.length,
    forumThreadId: scrim.forumThreadId,
    starterMessageId: scrim.starterMessageId,
    createdAt: scrim.createdAt.toISOString(),
    updatedAt: scrim.updatedAt.toISOString(),

    ...(includeParticipants
      ? {
          participants: participants
            .filter(
              (p: any) =>
                p.status === "CONFIRMED" ||
                p.status === "WAITING",
            )
            .map((p: any) => ({
              userId: p.userId,
              riotId:
                p.user?.riotAccount?.gameName &&
                p.user?.riotAccount?.tagLine
                  ? `${p.user.riotAccount.gameName}#${p.user.riotAccount.tagLine}`
                  : null,

              puuid:
                p.user?.riotAccount?.puuid ??
                null,


              gameName:
                p.user?.riotAccount?.gameName ??
                null,

              tagLine:
                p.user?.riotAccount?.tagLine ??
                null,

              profileIconId:
                p.user?.riotAccount?.profileIconId ?? null,

              currentTier:
                p.user?.riotAccount?.soloTier ?? null,
              currentRank:
                p.user?.riotAccount?.soloRank ?? null,
              currentLp:
                p.user?.riotAccount?.soloLp ?? null,

              peakTier:
                p.user?.balanceProfile?.peakTier ??
                null,
              peakRank:
                p.user?.balanceProfile?.peakRank ??
                null,
              peakLp:
                p.user?.balanceProfile?.peakLp ??
                null,

              tierEvaluation:
                p.user?.balanceProfile?.tierEvaluation ?? null,
              evaluationBaseTier:
                p.user?.balanceProfile?.evaluationBaseTier ?? null,
              evaluationBaseRank:
                p.user?.balanceProfile?.evaluationBaseRank ?? null,
              evaluationBaseLp:
                p.user?.balanceProfile?.evaluationBaseLp ?? null,
              evaluationLpOffset:
                p.user?.balanceProfile?.evaluationLpOffset ?? 0,
              scrimRankScore:
                p.user?.balanceProfile?.scrimRankScore ?? 50,

              wins:
                p.user?.stats?.wins ?? 0,
              losses:
                p.user?.stats?.losses ?? 0,

              mainPosition:
                p.mainPosition !== "ANY"
                  ? p.mainPosition
                  : (
                      p.user?.preferences?.mainPosition ??
                      "ANY"
                    ),

              subPosition:
                p.subPosition !== "ANY"
                  ? p.subPosition
                  : (
                      p.user?.preferences?.subPosition ??
                      "ANY"
                    ),

              team: p.team,
              status: p.status,
            })),
        }
      : {}),
  };
}

function participantInclude() {
  return {
    user: {
      include: {
        riotAccount: true,
        balanceProfile: true,
        stats: true,
        preferences: true,
      },
    },
  } as const;
}

export async function getScrims(
  options: ListOptions = {},
): Promise<ScrimListResponse> {
  const {
    type,
    status,
    activeOnly = false,
    limit = 100,
    includeParticipants = false,
    includeHistory = false,
  } = options;

  // 운영 기록은 DB에 그대로 보관. 공개 목록에서만 종료된 경기와
  // 생성된 지 5시간이 지난 일반내전을 제외합니다.
  const normalVisibleSince = new Date(Date.now() - 5 * 60 * 60 * 1000);
  const statusFilter = status
    ? status
    : activeOnly
      ? "OPEN"
      : {
          in: includeHistory ? PUBLIC_STATUSES : ["OPEN", "CLOSED", "TEAM_SELECTION", "IN_PROGRESS"],
        };

  if(includeHistory&&!includeParticipants){
    const rows=await prisma.scrim.findMany({where:{...(type?{type}:{}),status:statusFilter as any},orderBy:{createdAt:"desc"},take:Math.min(200,Math.max(1,limit)),
      select:{id:true,code:true,type:true,rule:true,status:true,bestOf:true,startAt:true,maxPlayers:true,forumThreadId:true,starterMessageId:true,createdAt:true,updatedAt:true}});
    const counts=rows.length?await prisma.scrimParticipant.groupBy({by:["scrimId","status"],where:{scrimId:{in:rows.map(s=>s.id)},status:{in:["CONFIRMED","WAITING"]}},_count:{_all:true}}):[];
    const numbers=new Map(counts.map(c=>[c.scrimId+":"+c.status,c._count._all]));
    return {items:rows.map(s=>({...toPublicScrim(s),participantCount:numbers.get(s.id+":CONFIRMED")??0,waitingCount:numbers.get(s.id+":WAITING")??0})),total:rows.length,generatedAt:new Date().toISOString()};
  }
  const scrims = await prisma.scrim.findMany({
    where: {
      ...(type ? { type } : {}),
      status: statusFilter as any,
      ...(!includeHistory ? {
        AND: [
          { status: { notIn: ["FINISHED", "CANCELLED", "DELETED"] as any } },
          {createdAt:{gt:normalVisibleSince}},
        ],
      } : {}),
    },

    // 운영 기록은 최신 생성순으로, 공개 모집 목록은 기존 시작 예정순으로.
    orderBy: includeHistory
      ? [{ createdAt: "desc" as const }]
      : [{ startAt: "asc" as const }, { createdAt: "desc" as const }],

    take: Math.min(
      Math.max(limit, 1),
      200,
    ),

    include: {
      participants: {
        where: {
          status: {
            in: [
              "CONFIRMED",
              "WAITING",
            ],
          },
        },

        ...(includeParticipants
          ? { include: participantInclude() }
          : {select:{status:true}}),
      },
    },
  });

  return {
    items: scrims.map((scrim) =>
      toPublicScrim(
        scrim,
        includeParticipants,
      ),
    ),
    total: scrims.length,
    generatedAt: new Date().toISOString(),
  };
}

export async function getScrimByCode(
  rawCode: string,
) {
  const code =
    rawCode.trim().replace(/\s+/g, "").toUpperCase();

  const scrim =
    await prisma.scrim.findUnique({
      where: { code },

      include: {
        participants: {
          where: {
            status: {
              in: [
                "CONFIRMED",
                "WAITING",
              ],
            },
          },

          include: participantInclude(),
        },

        games: {
          orderBy: {
            gameNumber: "asc",
          },
        },
      },
    });

  if (
    !scrim ||
    scrim.status === "DELETED" || (activeStatuses.includes(scrim.status) && scrim.createdAt <= cutoff())
  ) {
    return null;
  }

  return {
    ...toPublicScrim(scrim, true),

    games: scrim.games.map(
      (game) => ({
        gameNumber: game.gameNumber,
        status: game.status,
        winnerTeam: game.winnerTeam,
        startedAt:
          game.startedAt?.toISOString() ?? null,
        finishedAt:
          game.finishedAt?.toISOString() ?? null,
      }),
    ),
  };
}

export async function searchScrimsByCode(
  rawQuery: string,
  limit = 8,
) {
  const query =
    rawQuery.trim().replace(/\s+/g, "").toUpperCase();

  if (!query) {
    return [];
  }

  const scrims =
    await prisma.scrim.findMany({
      where: {
        OR:[{createdAt:{gt:cutoff()}},{status:{in:["FINISHED","CANCELLED"]}}],
        code: {
          startsWith: query,
          mode: "insensitive",
        },
        status: {
          not: "DELETED",
        },
      },

      orderBy: {
        createdAt: "desc",
      },

      take: Math.min(
        Math.max(limit, 1),
        20,
      ),

      include: {
        participants: {
          where: {
            status: {
              in: [
                "CONFIRMED",
                "WAITING",
              ],
            },
          },
        },
      },
    });

  return scrims.map((scrim) =>
    toPublicScrim(scrim, false),
  );
}
