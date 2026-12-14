// Additive migration: sub-account only. Existing tables and data untouched.
const {loadEnvConfig}=require('@next/env');
const {Client}=require('pg');
loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL missing');
const sql=String.raw`
CREATE TABLE IF NOT EXISTS "NgSubAccount" (
 "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
 "puuid" TEXT NOT NULL UNIQUE,
 "gameName" TEXT NOT NULL,
 "tagLine" TEXT NOT NULL,
 "linkedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;
(async()=>{
 const c=new Client({connectionString:process.env.DATABASE_URL}); await c.connect();
 try {await c.query('BEGIN');await c.query(sql);await c.query('COMMIT');console.log('✅ 부계정 전용 테이블 준비 (기존 계정·내전 데이터 유지)')}
 catch(e){await c.query('ROLLBACK');throw e}finally{await c.end()}
})().catch(e=>{console.error('❌ 부계정 테이블 준비 실패',e.message);process.exitCode=1});
