const {Client}=require('pg');require('@next/env').loadEnvConfig(process.cwd());
const SQL=`
CREATE TABLE IF NOT EXISTS "NgHalloweenWallet"("userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,"pumpkins" INT NOT NULL DEFAULT 0 CHECK("pumpkins">=0),"rankEquipped" BOOLEAN NOT NULL DEFAULT FALSE,"updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS "NgHalloweenPurchase"("id" TEXT PRIMARY KEY,"userId" TEXT NOT NULL REFERENCES "User"("id"),"sku" TEXT NOT NULL,"price" INT NOT NULL,"status" TEXT NOT NULL DEFAULT 'DELIVERED',"createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),"deliveredAt" TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS "ng_halloween_purchase_sku" ON "NgHalloweenPurchase"("sku","status");
CREATE TABLE IF NOT EXISTS "NgHalloweenStock"("sku" TEXT PRIMARY KEY,"total" INT NOT NULL,"remaining" INT NOT NULL CHECK("remaining">=0));
INSERT INTO "NgHalloweenStock" VALUES ('gift-starbucks',2,2),('gift-culture',1,1),('gift-mega',5,5) ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS "ng_rank_dm_ack_lookup" ON "AdminAuditLog" (("afterData"->>'settlementLogId'),("afterData"->>'userId')) WHERE "action"='RANKED_RESULT_DM_SENT' AND "targetType"='Scrim';
CREATE TABLE IF NOT EXISTS "NgDiscordDelivery"("key" TEXT PRIMARY KEY,"attempts" INT NOT NULL DEFAULT 0,"nextAttempt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),"sentAt" TIMESTAMPTZ,"errorCode" TEXT,"updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX IF NOT EXISTS "ng_discord_delivery_due" ON "NgDiscordDelivery"("nextAttempt") WHERE "sentAt" IS NULL;
`;
(async()=>{const c=new Client({connectionString:process.env.DATABASE_URL});await c.connect();try{await c.query('BEGIN');await c.query(SQL);await c.query('COMMIT');console.log('✅ 할로윈 이벤트 / DM 재시도 테이블 준비 완료 (기존 데이터 보존)')}catch(e){await c.query('ROLLBACK');throw e}finally{await c.end()}})().catch(e=>{console.error(e.message);process.exitCode=1});
