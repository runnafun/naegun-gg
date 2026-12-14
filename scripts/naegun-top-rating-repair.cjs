// NGG_TOP_RATING_LOCK_V1 — 탑레이팅 진단 + 복구.
// 회원이 탑레이팅을 등록한 기록이 있는데 평가 기준 티어가 비어 있으면(=현재 솔로랭크를 따라 내려가는 상태)
// 등록 기록의 값으로 되돌린다. 그 밖의 데이터는 건드리지 않는다. 여러 번 실행해도 안전하다.
const {loadEnvConfig}=require('@next/env');
const {Client}=require('pg');
loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL missing');
const LATEST=String.raw`
 SELECT DISTINCT ON ("targetId") "targetId" AS "userId",
   "afterData"->>'evaluationBaseTier' AS tier,
   NULLIF("afterData"->>'evaluationBaseRank','') AS rank,
   COALESCE(("afterData"->>'evaluationBaseLp')::int,0) AS lp
 FROM "AdminAuditLog"
 WHERE "action"='TOP_RATING_REGISTERED' AND "targetType"='User' AND "targetId" IS NOT NULL
   AND "afterData"->>'evaluationBaseTier' IS NOT NULL
 ORDER BY "targetId","createdAt" DESC`;
(async()=>{
 const c=new Client({connectionString:process.env.DATABASE_URL}); await c.connect();
 try {
  const one=async(sql)=>Number((await c.query(sql)).rows[0].n);
  const members=await one('SELECT COUNT(*) n FROM "RiotAccount"');
  const registered=await one(`SELECT COUNT(*) n FROM (${LATEST}) t`);
  const fixedBase=await one('SELECT COUNT(*) n FROM "BalanceProfile" WHERE "evaluationBaseTier" IS NOT NULL');
  const broken=await one(`SELECT COUNT(*) n FROM (${LATEST}) t LEFT JOIN "BalanceProfile" b ON b."userId"=t."userId" WHERE b."userId" IS NOT NULL AND (b."evaluationBaseTier" IS NULL OR b."peakTier" IS NULL)`);
  console.log('--- 탑레이팅 진단 ---');
  console.log(`라이엇 계정 연결 회원            : ${members}명`);
  console.log(`탑레이팅을 등록한 회원           : ${registered}명`);
  console.log(`평가 기준 티어가 고정된 회원     : ${fixedBase}명`);
  console.log(`등록했는데 고정이 풀려 있는 회원 : ${broken}명`);
  await c.query('BEGIN');
  const r=await c.query(`
   UPDATE "BalanceProfile" b SET
     "evaluationBaseTier"=CASE WHEN b."evaluationBaseTier" IS NULL THEN t.tier ELSE b."evaluationBaseTier" END,
     "evaluationBaseRank"=CASE WHEN b."evaluationBaseTier" IS NULL THEN t.rank ELSE b."evaluationBaseRank" END,
     "evaluationBaseLp"=CASE WHEN b."evaluationBaseTier" IS NULL THEN t.lp ELSE b."evaluationBaseLp" END,
     "peakTier"=CASE WHEN b."peakTier" IS NULL THEN t.tier ELSE b."peakTier" END,
     "peakRank"=CASE WHEN b."peakTier" IS NULL THEN t.rank ELSE b."peakRank" END,
     "peakLp"=CASE WHEN b."peakTier" IS NULL THEN t.lp ELSE b."peakLp" END,
     "updatedAt"=NOW() AT TIME ZONE 'UTC'
   FROM (${LATEST}) t
   WHERE b."userId"=t."userId" AND (b."evaluationBaseTier" IS NULL OR b."peakTier" IS NULL)`);
  await c.query('COMMIT');
  console.log(r.rowCount?`✅ ${r.rowCount}명의 탑레이팅 고정을 복구했습니다.`:'✅ 복구할 회원 없음 (등록된 탑레이팅은 모두 고정 상태)');
  if(registered===0)console.log('⚠️ 탑레이팅 등록 기록이 0건입니다. 봇에서 등록한 탑레이팅이 사이트에 저장되지 않고 있을 수 있습니다.');
 } catch(e){await c.query('ROLLBACK').catch(()=>{});throw e} finally {await c.end()}
})().catch(e=>{console.error('❌ 탑레이팅 진단 실패',e.message);process.exitCode=1});
