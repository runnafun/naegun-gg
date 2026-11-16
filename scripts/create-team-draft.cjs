require('@next/env').loadEnvConfig(process.cwd(),false);
const {Client}=require('pg');
const c=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:8000});
(async()=>{try{await c.connect();await c.query('CREATE TABLE IF NOT EXISTS "NgTeamDraft" ("code" text PRIMARY KEY, "state" jsonb NOT NULL, "updatedAt" timestamptz NOT NULL DEFAULT NOW())');console.log('팀 뽑기 테이블 준비 완료')}catch(e){console.error(e.message);process.exitCode=1}finally{await c.end()}})();
