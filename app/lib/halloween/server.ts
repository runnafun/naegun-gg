import {randomInt,randomUUID} from 'node:crypto';
import {prisma} from '@/app/lib/prisma';
import {Prisma} from '@/app/generated/prisma/client';
import {EVENT_ID,EVENT_PRODUCTS,eventActive,pumpkinAmount} from './catalog';
export async function grantHalloweenBox(tx:Prisma.TransactionClient,scrimId:string,userId:string,finishedAt:Date){
 if(!eventActive(finishedAt.getTime()))return 0;
 const id=`${EVENT_ID}:${scrimId}:${userId}`;
 await tx.$executeRaw`INSERT INTO "NgShopItem"("id","userId","sku","scrimId","meta") VALUES (${id},${userId},'halloween-box',${scrimId},${JSON.stringify({event:EVENT_ID})}::jsonb) ON CONFLICT("id") DO NOTHING`;
 return 1;
}
async function lockWallet(tx:Prisma.TransactionClient,userId:string){
 const user=await tx.user.findUnique({where:{id:userId},select:{status:true}});if(user?.status!=='ACTIVE')throw Error('활성 회원만 이용할 수 있습니다.');
 await tx.$executeRaw`INSERT INTO "NgHalloweenWallet"("userId") VALUES (${userId}) ON CONFLICT DO NOTHING`;
 const rows=await tx.$queryRaw<{pumpkins:number;rankEquipped:boolean}[]>`SELECT * FROM "NgHalloweenWallet" WHERE "userId"=${userId} FOR UPDATE`;return rows[0];
}
export async function openHalloweenBox(userId:string,itemId:string){
 return prisma.$transaction(async tx=>{
  await lockWallet(tx,userId);
  const rows=await tx.$queryRaw<{sku:string;status:string;meta:{pumpkins?:number}}[]>`SELECT "sku","status","meta" FROM "NgShopItem" WHERE "id"=${itemId} AND "userId"=${userId} FOR UPDATE`;
  const item=rows[0];if(item?.sku!=='halloween-box')throw Error('보유한 할로윈 박스가 아닙니다.');
  if(item.status==='CONSUMED')return {ok:true,pumpkins:item.meta.pumpkins??0,replayed:true};
  if(item.status!=='AVAILABLE')throw Error('열 수 없는 박스입니다.');
  const amount=pumpkinAmount(randomInt(100));
  await tx.$executeRaw`UPDATE "NgShopItem" SET "status"='CONSUMED',"consumedAt"=NOW(),"updatedAt"=NOW(),"meta"=${JSON.stringify({event:EVENT_ID,pumpkins:amount})}::jsonb WHERE "id"=${itemId}`;
  await tx.$executeRaw`UPDATE "NgHalloweenWallet" SET "pumpkins"="pumpkins"+${amount},"updatedAt"=NOW() WHERE "userId"=${userId}`;
  return {ok:true,pumpkins:amount};
 });
}
export async function buyHalloweenItem(userId:string,sku:string,requestId:string){
 const p=EVENT_PRODUCTS.find(p=>p.sku===sku);if(!p||!/^[0-9a-f-]{36}$/i.test(requestId))throw Error('잘못된 구매 요청입니다.');
 return prisma.$transaction(async tx=>{
  const wallet=await lockWallet(tx,userId),id=`${userId}:${requestId}`;
  const previous=await tx.$queryRaw<{id:string;sku:string}[]>`SELECT "id","sku" FROM "NgHalloweenPurchase" WHERE "id"=${id}`;
  if(previous.length){if(previous[0].sku!==sku)throw Error('이미 사용한 요청입니다.');return {ok:true,replayed:true}}
  if(!eventActive())throw Error('이벤트 교환 기간이 아닙니다.');
  if(wallet.pumpkins<p.price)throw Error('호박이 부족합니다.');
  if(p.unique){
   const owned=await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "NgShopItem" WHERE "userId"=${userId} AND "sku"=${sku} LIMIT 1`;
   const claimed=await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "NgHalloweenPurchase" WHERE "userId"=${userId} AND "sku"=${sku} LIMIT 1`;
   if(owned.length||claimed.length)throw Error('이미 보유하거나 교환한 상품입니다.');
  }
  if(sku==='rank-shield'){
   await tx.defenseStats.upsert({where:{userId},create:{userId},update:{}});
   await tx.$queryRaw`SELECT "userId" FROM "DefenseStats" WHERE "userId"=${userId} FOR UPDATE`;
   if((await tx.defenseStats.findUnique({where:{userId}}))!.tickets>=2)throw Error('보호막이 이미 2칸입니다.');
  }
  if(p.stock!==undefined){const count=await tx.$executeRaw`UPDATE "NgHalloweenStock" SET "remaining"="remaining"-1 WHERE "sku"=${sku} AND "remaining">0`;if(count!==1)throw Error('준비된 상품이 모두 소진되었습니다.');}
  await tx.$executeRaw`UPDATE "NgHalloweenWallet" SET "pumpkins"="pumpkins"-${p.price},"updatedAt"=NOW() WHERE "userId"=${userId}`;
  const status=p.stock===undefined?'DELIVERED':'PENDING';
  await tx.$executeRaw`INSERT INTO "NgHalloweenPurchase"("id","userId","sku","price","status") VALUES (${id},${userId},${sku},${p.price},${status})`;
  if(p.stock===undefined)await tx.$executeRaw`INSERT INTO "NgShopItem"("id","userId","sku","meta") VALUES (${randomUUID()},${userId},${sku},${JSON.stringify({event:EVENT_ID})}::jsonb)`;
  return {ok:true,pending:status==='PENDING'};
 },{maxWait:5000,timeout:10000});
}
export async function equipHalloweenRank(userId:string,itemId:string|null){
 return prisma.$transaction(async tx=>{await lockWallet(tx,userId);
  if(itemId){const own=await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "NgShopItem" WHERE "id"=${itemId} AND "userId"=${userId} AND "sku"='halloween-rank' AND "status"='AVAILABLE'`;if(!own.length)throw Error('보유한 랭크 아이콘이 아닙니다.');}
  await tx.$executeRaw`UPDATE "NgHalloweenWallet" SET "rankEquipped"=${!!itemId},"updatedAt"=NOW() WHERE "userId"=${userId}`;
  return {ok:true,rankEquipped:!!itemId};
 });
}
export async function halloweenRankMap(ids:string[]){if(!ids.length)return new Set<string>();const rows=await prisma.$queryRaw<{userId:string}[]>`SELECT "userId" FROM "NgHalloweenWallet" WHERE "rankEquipped"=TRUE AND "userId" IN (${Prisma.join([...new Set(ids)])})`;return new Set(rows.map(r=>r.userId))}
export async function halloweenState(userId?:string){
 const [stocks,wallet,items,claims]=await Promise.all([
  prisma.$queryRaw<{sku:string;total:number;remaining:number}[]>`SELECT * FROM "NgHalloweenStock"`,
  userId?prisma.$queryRaw<{pumpkins:number;rankEquipped:boolean}[]>`SELECT "pumpkins","rankEquipped" FROM "NgHalloweenWallet" WHERE "userId"=${userId}`:[],
  userId?prisma.$queryRaw<{id:string;sku:string;status:string}[]>`SELECT "id","sku","status" FROM "NgShopItem" WHERE "userId"=${userId} AND ("sku"='halloween-box' OR "sku"='halloween-rank' OR "sku" IN ('frame-20','frame-21','frame-22','frame-23')) AND "status"='AVAILABLE'`:[],
  userId?prisma.$queryRaw<{id:string;sku:string;status:string}[]>`SELECT "id","sku","status" FROM "NgHalloweenPurchase" WHERE "userId"=${userId} ORDER BY "createdAt" DESC`:[],
 ]);
 return {ok:true,loggedIn:!!userId,active:eventActive(),pumpkins:wallet[0]?.pumpkins??0,rankEquipped:wallet[0]?.rankEquipped??false,stocks,items,claims};
}
