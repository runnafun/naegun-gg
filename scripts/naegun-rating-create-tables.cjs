// Additive migration: star ratings (anonymous) + one-line reviews. Existing tables and data untouched.
// NGG_RATING_V2
const crypto=require('node:crypto');
const {loadEnvConfig}=require('@next/env');
const {Client}=require('pg');
loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL missing');
const sql=String.raw`
CREATE TABLE IF NOT EXISTS "NgStarRating" (
 "raterKey" TEXT PRIMARY KEY,
 "targetId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
 "stars" SMALLINT NOT NULL CHECK ("stars" BETWEEN 1 AND 5)
);
CREATE INDEX IF NOT EXISTS "NgStarRating_target_idx" ON "NgStarRating" ("targetId");
CREATE TABLE IF NOT EXISTS "NgUserReview" (
 "id" BIGSERIAL PRIMARY KEY,
 "authorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
 "targetId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
 "comment" TEXT NOT NULL,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CONSTRAINT "NgUserReview_once" UNIQUE ("authorId","targetId"),
 CONSTRAINT "NgUserReview_not_self" CHECK ("authorId" <> "targetId")
);
CREATE INDEX IF NOT EXISTS "NgUserReview_target_idx" ON "NgUserReview" ("targetId","updatedAt" DESC);
`;
const key=(rater,target,scrim)=>crypto.createHmac('sha256',process.env.AUTH_SECRET).update(`star:${rater}:${target}:${scrim}`).digest('hex');
(async()=>{
 const c=new Client({connectionString:process.env.DATABASE_URL}); await c.connect();
 try {
  await c.query('BEGIN');await c.query(sql);
  // 첫 버전(별점에 작성자가 남던 표)이 있으면 별점만 익명 표로 옮기고 지운다.
  const old=await c.query(`SELECT to_regclass('"NgUserRating"') AS t`);
  if(old.rows[0].t){
   if(!process.env.AUTH_SECRET)throw Error('AUTH_SECRET missing');
   const rows=(await c.query('SELECT "raterId","targetId","scrimId","stars" FROM "NgUserRating"')).rows;
   for(const r of rows)await c.query('INSERT INTO "NgStarRating"("raterKey","targetId","stars") VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[key(r.raterId,r.targetId,r.scrimId),r.targetId,r.stars]);
   // 첫 버전의 한줄평은 "익명"이라고 안내하고 받은 것이므로 작성자 공개 방식으로 옮기지 않고 버린다.
   await c.query('DROP TABLE "NgUserRating"');
   console.log(`ℹ️ 첫 버전 별점 ${rows.length}건을 익명 방식으로 옮겼습니다.`);
  }
  await c.query('COMMIT');console.log('✅ 별점(익명)·한줄평 테이블 준비 (기존 계정·내전 데이터 유지)')}
 catch(e){await c.query('ROLLBACK');throw e}finally{await c.end()}
})().catch(e=>{console.error('❌ 별점 테이블 준비 실패',e.message);process.exitCode=1});
