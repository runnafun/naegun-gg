import {prisma} from '@/app/lib/prisma';
import {Prisma} from '@/app/generated/prisma/client';
type MatchRow={puuid:string;queueId:number;data:{info:{participants:Record<string,unknown>[]}}};
type PositionRow={userId:string;mainPosition:string;subPosition:string};
export async function lookupHistory(players:{userId:string;puuid:string|null}[]){
 const puuids=[...new Set(players.map(p=>p.puuid).filter((p):p is string=>!!p))];
 const userIds=[...new Set(players.filter(p=>p.puuid).map(p=>p.userId))];
 if(!puuids.length)return {matches:[] as MatchRow[],positions:[] as PositionRow[]};
 // Keep all historical matches for TOP2, but transfer only this player's display fields.
 const matches=await prisma.$queryRaw<MatchRow[]>`
 SELECT m."puuid",m."queueId",jsonb_build_object('info',jsonb_build_object('participants',
   CASE WHEN me.p IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object(
    'puuid',me.p->'puuid','championName',me.p->'championName','win',me.p->'win',
    'teamPosition',me.p->'teamPosition','individualPosition',me.p->'individualPosition')) END)) AS data
 FROM "RiotMatchCache" m
 LEFT JOIN LATERAL (SELECT p FROM jsonb_array_elements(CASE WHEN jsonb_typeof(m.data->'info'->'participants')='array' THEN m.data->'info'->'participants' ELSE '[]'::jsonb END) p WHERE p->>'puuid'=m."puuid" LIMIT 1) me ON true
 WHERE m."puuid" IN (${Prisma.join(puuids)}) AND m."queueId" IN (400,420,430,440,490)
 ORDER BY m."gameCreation" DESC`;
 const positions=await prisma.$queryRaw<PositionRow[]>`
 SELECT u."userId",h."mainPosition",h."subPosition" FROM (VALUES ${Prisma.join(userIds.map(id=>Prisma.sql`(${id}::text)`))}) AS u("userId")
 CROSS JOIN LATERAL (SELECT "mainPosition","subPosition" FROM "ScrimParticipant"
 WHERE "userId"=u."userId" AND "status" IN ('CONFIRMED','WAITING') ORDER BY "joinedAt" DESC LIMIT 100) h`;
 return {matches,positions};
}
