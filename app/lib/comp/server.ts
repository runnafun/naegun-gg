// NGG_COMP_V1 — 조합 체크 서버 쪽: 집계 통계 읽기, 닮은 프로 경기 찾기
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/app/lib/prisma";
import tagFile from "@/app/data/champion-tags.json";

import type { TagTable } from "./core";
import type { ChampionDetail, CompStats, LineupFile, SimilarGame } from "./stats";

export const CHAMPION_TAGS = tagFile.champions as unknown as TagTable;

const STATS_TTL_MS = 10 * 60 * 1000;
let statsCache: { expires: number; data: CompStats | null } | null = null;
let statsPending: Promise<CompStats | null> | null = null;

/** 미리 집계해 둔 프로 통계. 아직 없으면 null (화면은 태그 진단만 보여준다). */
export async function getCompStats(): Promise<CompStats | null> {
  if (statsCache && statsCache.expires > Date.now()) return statsCache.data;
  if (statsPending) return statsPending;
  statsPending = (async () => {
    try {
      const rows = await prisma.$queryRaw<{ data: CompStats }[]>`
        SELECT "data" FROM "NgProStat" WHERE "key" = 'comp-v1'`;
      const data = rows[0]?.data ?? null;
      statsCache = { expires: Date.now() + STATS_TTL_MS, data };
      return data;
    } catch (error) {
      console.error("COMP_STATS", error instanceof Error ? error.message : error);
      // 표가 아직 없을 때도 1분은 다시 묻지 않는다.
      statsCache = { expires: Date.now() + 60 * 1000, data: statsCache?.data ?? null };
      return statsCache.data;
    } finally {
      statsPending = null;
    }
  })();
  return statsPending;
}

type SimilarRow = {
  gameId: string;
  playedAt: Date;
  leagueKey: string;
  tournament: string | null;
  patch: string | null;
  blueTeam: string;
  redTeam: string;
  bluePicks: string[];
  redPicks: string[];
  winner: number;
  lengthMinutes: number | null;
  vod: string | null;
  mb: number;
  mr: number;
  eb: number;
  er: number;
};

const similarCache = new Map<string, { expires: number; data: SimilarGame[] }>();

/** 태그 표에 있는 챔피언 이름만 통과시킨다 (최대 5개) */
export function cleanChampionNames(input: unknown): string[] {
  if (typeof input !== "string") return [];
  const names = input.split("|").map((name) => name.trim()).filter((name) => name in CHAMPION_TAGS);
  return [...new Set(names)].slice(0, 5);
}

/**
 * 내 조합(과 상대 조합)과 챔피언이 가장 많이 겹치는 프로 경기.
 * 내 챔피언이 3개 이상 겹치는 경기만 돌려준다.
 */
export async function findSimilarGames(mine: string[], enemy: string[], limit = 3): Promise<SimilarGame[]> {
  if (mine.length < 3) return [];
  const key = `${[...mine].sort().join("|")}//${[...enemy].sort().join("|")}//${limit}`;
  const cached = similarCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;

  const mineArray = Prisma.sql`ARRAY[${Prisma.join(mine)}]::text[]`;
  // 상대 조합을 안 넣었으면 어떤 챔피언과도 겹치지 않는 값을 쓴다.
  const enemyArray = Prisma.sql`ARRAY[${Prisma.join(enemy.length ? enemy : ["-"])}]::text[]`;
  const rows = await prisma.$queryRaw<SimilarRow[]>`
    SELECT * FROM (
      SELECT g."gameId", g."playedAt", g."leagueKey", t."name" AS "tournament", g."patch",
             g."blueTeam", g."redTeam", g."bluePicks", g."redPicks", g."winner", g."lengthMinutes", g."vod",
             (SELECT COUNT(*) FROM unnest(g."bluePicks") c WHERE c = ANY(${mineArray}))::int AS "mb",
             (SELECT COUNT(*) FROM unnest(g."redPicks") c WHERE c = ANY(${mineArray}))::int AS "mr",
             (SELECT COUNT(*) FROM unnest(g."bluePicks") c WHERE c = ANY(${enemyArray}))::int AS "eb",
             (SELECT COUNT(*) FROM unnest(g."redPicks") c WHERE c = ANY(${enemyArray}))::int AS "er"
      FROM "NgProGame" g
      LEFT JOIN "NgProTournament" t ON t."overviewPage" = g."overviewPage"
      WHERE g."winner" IN (1, 2) AND (g."bluePicks" && ${mineArray} OR g."redPicks" && ${mineArray})
    ) x
    WHERE GREATEST(x."mb", x."mr") >= 3
    ORDER BY GREATEST(x."mb" * 2 + x."er", x."mr" * 2 + x."eb") DESC, x."playedAt" DESC
    LIMIT ${Math.min(Math.max(limit, 1), 10)}`;

  const data = rows.map((row): SimilarGame => {
    const side: 1 | 2 = row.mb * 2 + row.er >= row.mr * 2 + row.eb ? 1 : 2;
    return {
      gameId: row.gameId,
      date: new Date(row.playedAt).toISOString().slice(0, 10),
      league: row.leagueKey,
      tournament: row.tournament ?? row.leagueKey,
      patch: row.patch,
      blueTeam: row.blueTeam,
      redTeam: row.redTeam,
      bluePicks: row.bluePicks,
      redPicks: row.redPicks,
      side,
      overlap: side === 1 ? row.mb : row.mr,
      won: Number(row.winner) === side,
      lengthMinutes: row.lengthMinutes === null ? null : Number(row.lengthMinutes),
      vod: row.vod && /^https?:\/\//i.test(row.vod) ? row.vod : null,
    };
  });

  if (similarCache.size > 500) similarCache.clear();
  similarCache.set(key, { expires: Date.now() + STATS_TTL_MS, data });
  return data;
}

// ---------- NGG_COMP_V2 ----------

/** 태그 표의 챔피언을 Data Dragon id 로 찾는다 (대소문자 무시) */
const NAME_BY_ID = new Map(Object.entries(CHAMPION_TAGS).map(([name, tag]) => [tag.id.toLowerCase(), name]));
export const championNameById = (id: string): string | null => NAME_BY_ID.get(id.toLowerCase()) ?? null;

/** 검색창·표에 쓰는 챔피언 목록 (이름순) */
export const CHAMPION_LIST = Object.entries(CHAMPION_TAGS)
  .map(([name, tag]) => ({ name, id: tag.id, ko: tag.ko }))
  .sort((a, b) => a.ko.localeCompare(b.ko, "ko"));

const blobCache = new Map<string, { expires: number; data: unknown }>();

async function readBlob<T>(key: string): Promise<T | null> {
  const cached = blobCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.data as T | null;
  let data: T | null = null;
  let ttl = STATS_TTL_MS;
  try {
    const rows = await prisma.$queryRaw<{ data: T }[]>`SELECT "data" FROM "NgProStat" WHERE "key" = ${key}`;
    data = rows[0]?.data ?? null;
  } catch (error) {
    console.error("COMP_BLOB", key, error instanceof Error ? error.message : error);
    data = (cached?.data as T | null | undefined) ?? null;
    ttl = 60 * 1000;
  }
  if (blobCache.size > 400) blobCache.clear();
  blobCache.set(key, { expires: Date.now() + ttl, data });
  return data;
}

/** 챔피언 한 명의 빌드·상성·최근 프로 경기 */
export function getChampionDetail(id: string): Promise<ChampionDetail | null> {
  const name = championNameById(id);
  if (!name) return Promise.resolve(null);
  return readBlob<ChampionDetail>(`champ:${CHAMPION_TAGS[name].id}`);
}

/** 프로 팀 로고 (팀 이름 → /pro-teams/파일). 꺼져 있거나 아직 안 받았으면 빈 표. */
export async function getTeamLogos(): Promise<Record<string, string>> {
  const file = await readBlob<{ logos?: Record<string, string> }>("team-logos-v1");
  return file?.logos ?? {};
}

/** 최근 프로 경기의 조합 목록 */
export async function getLineups(): Promise<LineupFile | null> {
  return readBlob<LineupFile>("lineups-v1");
}
