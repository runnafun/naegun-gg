#!/usr/bin/env node
// NGG_PRO_REPORT_V1 — 수집한 프로 경기 데이터 요약 (읽기 전용, DB 를 바꾸지 않는다)
const { loadEnvConfig } = require('@next/env');
const { Client } = require('pg');
loadEnvConfig(process.cwd());
(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const q = async (sql) => (await db.query(sql)).rows;
  const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) : '-');
  try {
    const t = (await q(`SELECT (SELECT COUNT(*) FROM "NgProTournament")::int t,(SELECT COUNT(*) FROM "NgProGame")::int g,
      (SELECT COUNT(*) FROM "NgProDraft")::int d,(SELECT COUNT(*) FROM "NgProPlayerGame")::int p,
      (SELECT COUNT(*) FROM "NgProGame" WHERE "winner" IS NULL)::int nw,(SELECT COUNT(*) FROM "NgProGame" WHERE "playedAt" IS NULL)::int nt,
      (SELECT COUNT(*) FROM "NgProGame" WHERE "patch" IS NULL)::int np,(SELECT COUNT(*) FROM "NgProGame" WHERE cardinality("bluePicks")<>5 OR cardinality("redPicks")<>5)::int bp,
      (SELECT COUNT(*) FROM "NgProGame" g WHERE NOT EXISTS (SELECT 1 FROM "NgProDraft" d WHERE d."gameId"=g."gameId"))::int nd,
      (SELECT COUNT(*) FROM (SELECT "gameId" FROM "NgProPlayerGame" GROUP BY 1 HAVING COUNT(*)<>10) x)::int p10`))[0];
    console.log('=== 1. 전체 ===');
    console.log(`대회 ${t.t} / 경기 ${t.g} / 밴픽 ${t.d} / 선수기록 ${t.p}`);
    console.log(`빈 값: 승자없음 ${t.nw}, 시간없음 ${t.nt}, 패치없음 ${t.np}, 픽5개아님 ${t.bp}, 밴픽표없음 ${t.nd}, 선수10명아님 ${t.p10}`);

    console.log('=== 2. 연도·리그별 경기 수와 블루 승률 ===');
    for (const r of await q(`SELECT EXTRACT(YEAR FROM "playedAt")::int y,"leagueKey" k,COUNT(*)::int g,COUNT(*) FILTER (WHERE "winner"=1)::int b FROM "NgProGame" GROUP BY 1,2 ORDER BY 1,2`))
      console.log(`${r.y} ${String(r.k).padEnd(11)} ${String(r.g).padStart(4)}판  블루 ${pct(r.b, r.g)}%`);

    console.log('=== 3. 패치별 경기 수 ===');
    console.log((await q(`SELECT "patch" p,COUNT(*)::int g,MIN("playedAt") a FROM "NgProGame" GROUP BY 1 ORDER BY 3`)).map((r) => `${r.p}:${r.g}`).join('  '));

    console.log('=== 4. 밴픽표의 팀1 이 블루팀인가 ===');
    for (const r of await q(`SELECT EXTRACT(YEAR FROM g."playedAt")::int y,COUNT(*)::int n,COUNT(*) FILTER (WHERE d."team1"=g."blueTeam")::int same,
      COUNT(*) FILTER (WHERE d."team1"=g."redTeam")::int swapped,
      COUNT(*) FILTER (WHERE d."team1Picks" <@ g."bluePicks" AND d."team1Picks" @> g."bluePicks")::int picksame,
      COUNT(*) FILTER (WHERE d."team1Picks" <@ g."redPicks" AND d."team1Picks" @> g."redPicks")::int pickswapped
      FROM "NgProDraft" d JOIN "NgProGame" g USING ("gameId") GROUP BY 1 ORDER BY 1`))
      console.log(`${r.y}: ${r.n}판 / 팀이름 같음 ${r.same}, 반대 ${r.swapped} / 픽 구성 같음 ${r.picksame}, 반대 ${r.pickswapped}`);

    console.log('=== 5. 밴픽표 값 상태 ===');
    const dv = (await q(`SELECT COUNT(*) FILTER (WHERE '' = ANY("team1Picks"||"team2Picks"))::int ep,
      COUNT(*) FILTER (WHERE '' = ANY("team1Bans"||"team2Bans"))::int eb,
      COUNT(*) FILTER (WHERE 'None' = ANY("team1Bans"||"team2Bans"))::int nb,
      COUNT(*) FILTER (WHERE '' = ANY("team1Roles"||"team2Roles"))::int er FROM "NgProDraft"`))[0];
    console.log(`픽 빈칸 ${dv.ep}판, 밴 빈칸 ${dv.eb}판, 밴 None ${dv.nb}판, 포지션 빈칸 ${dv.er}판`);
    console.log('포지션 표기: ' + (await q(`SELECT r,COUNT(*)::int n FROM (SELECT unnest("team1Roles"||"team2Roles") r FROM "NgProDraft") x GROUP BY 1 ORDER BY 2 DESC LIMIT 12`)).map((r) => `${r.r || '(빈칸)'}:${r.n}`).join('  '));
    console.log('선수기록 포지션: ' + (await q(`SELECT COALESCE("role",'(없음)') r,COUNT(*)::int n FROM "NgProPlayerGame" GROUP BY 1 ORDER BY 2 DESC LIMIT 12`)).map((r) => `${r.r}:${r.n}`).join('  '));
    console.log('선수기록 진영값: ' + (await q(`SELECT COALESCE("side"::text,'(없음)') s,COUNT(*)::int n FROM "NgProPlayerGame" GROUP BY 1 ORDER BY 2 DESC`)).map((r) => `${r.s}:${r.n}`).join('  '));
    const ex = (await q(`SELECT d.*,g."blueTeam",g."redTeam",g."winner" FROM "NgProDraft" d JOIN "NgProGame" g USING ("gameId") ORDER BY g."playedAt" DESC LIMIT 1`))[0];
    if (ex) console.log(`최근 예) 블루 ${ex.blueTeam} / 레드 ${ex.redTeam} / 팀1 ${ex.team1}\n  팀1 밴 ${ex.team1Bans.join(',')} | 픽 ${ex.team1Picks.join(',')} | 포지션 ${ex.team1Roles.join(',')}\n  팀2 밴 ${ex.team2Bans.join(',')} | 픽 ${ex.team2Picks.join(',')} | 포지션 ${ex.team2Roles.join(',')}`);

    console.log('=== 6. 챔피언 목록 (이름|픽|밴|승률|주포지션들) ===');
    const champs = await q(`
      WITH p AS (SELECT "champion" c,COUNT(*)::int picks,COUNT(*) FILTER (WHERE "win")::int wins FROM "NgProPlayerGame" GROUP BY 1),
      b AS (SELECT c,COUNT(*)::int bans FROM (SELECT unnest("blueBans"||"redBans") c FROM "NgProGame") x GROUP BY 1),
      r AS (SELECT c,string_agg(role||n::text,'/' ORDER BY n DESC) roles FROM (SELECT "champion" c,LEFT(COALESCE("role",'?'),3) role,COUNT(*)::int n FROM "NgProPlayerGame" GROUP BY 1,2) x WHERE n>=5 GROUP BY 1)
      SELECT COALESCE(p.c,b.c) c,COALESCE(p.picks,0) picks,COALESCE(b.bans,0) bans,COALESCE(p.wins,0) wins,r.roles
      FROM p FULL JOIN b ON b.c=p.c LEFT JOIN r ON r.c=COALESCE(p.c,b.c) ORDER BY COALESCE(p.picks,0)+COALESCE(b.bans,0) DESC`);
    console.log(`챔피언 ${champs.length}개`);
    for (const r of champs) console.log(`${r.c}|${r.picks}|${r.bans}|${pct(r.wins, r.picks)}|${r.roles ?? ''}`);

    console.log('=== 7. 경기 시간과 오브젝트 ===');
    const o = (await q(`SELECT ROUND(AVG("lengthMinutes")::numeric,1) avg,ROUND(MIN("lengthMinutes")::numeric,1) mn,ROUND(MAX("lengthMinutes")::numeric,1) mx,
      COUNT(*) FILTER (WHERE "lengthMinutes"<28)::int s,COUNT(*) FILTER (WHERE "lengthMinutes">=28 AND "lengthMinutes"<35)::int m,COUNT(*) FILTER (WHERE "lengthMinutes">=35)::int l,
      COUNT(*) FILTER (WHERE ("blueStats"->>'gold') IS NULL)::int nogold,COUNT(*) FILTER (WHERE ("blueStats"->>'dragons') IS NULL)::int nodrag,
      COUNT(*) FILTER (WHERE ("blueStats"->>'grubs') IS NULL)::int nogrub FROM "NgProGame"`))[0];
    console.log(`평균 ${o.avg}분 (최소 ${o.mn}, 최대 ${o.mx}) / 28분 미만 ${o.s}, 28~35분 ${o.m}, 35분 이상 ${o.l}`);
    console.log(`값 없음: 골드 ${o.nogold}판, 용 ${o.nodrag}판, 유충 ${o.nogrub}판`);
    console.log('=== 끝. 이 출력 전체를 복사해서 보내주세요 ===');
  } finally {
    await db.end();
  }
})().catch((e) => { console.error('❌', e.message); process.exitCode = 1; });
