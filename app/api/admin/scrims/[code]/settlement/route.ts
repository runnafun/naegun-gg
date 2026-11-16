import {grantHalloweenBox} from '@/app/lib/halloween/server';
import {MAX_SHIELDS} from "@/app/lib/rank-config";
import { NextRequest,NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import {applyShopSettlementEffects} from "@/app/lib/naegun-shop-db";
import { requireAdmin } from "@/app/lib/admin-auth";
import { applyProtection,applyRankResult,getRank,loadRankSettlement } from "@/app/lib/ranked-rewards";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@/app/generated/prisma/client";
async function roster(db:Prisma.TransactionClient,code:string){
  const scrim=await db.scrim.findUnique({where:{code},select:{id:true,type:true,participants:{
    where:{status:"CONFIRMED"},orderBy:{userId:"asc"},select:{id:true,userId:true,team:true,user:{select:{
      discordAccount:{select:{discordUserId:true,username:true}},riotAccount:{select:{gameName:true,tagLine:true}}
    }}}}}});
  if(!scrim||scrim.type!=="RANKED")throw new Error("랭크내전을 찾을 수 없습니다.");
  const paid=await db.adminAuditLog.findFirst({where:{targetId:scrim.id,targetType:"Scrim",action:"RANKED_SETTLED"},select:{id:true}})
    ||await db.walletTransaction.findFirst({where:{scrimId:scrim.id,type:{in:["SCRIM_WIN","SCRIM_LOSS"]}},select:{id:true}});
  if(paid)throw new Error("이미 정산 기록이 있는 내전입니다. 추가 지급하지 않았습니다.");
  const participants=scrim.participants;
  if(participants.length!==10||["A","B"].some(side=>participants.filter(p=>p.team===side).length!==5))
    throw new Error("블루와 레드에 각각 5명을 배정한 뒤 정산하세요.");
  return {scrim,participants,revision:JSON.stringify(participants.map(p=>[p.userId,p.team]))};
}
export const dynamic="force-dynamic";
const fail=(message:string,status:number)=>NextResponse.json({ok:false,error:message},{status});
type Params={params:Promise<{code:string}>};
function err(e:unknown){return e instanceof Error?e.message:String(e)}

export async function GET(request:NextRequest,context:Params){
  const admin=await requireAdmin(request);
  if(!admin.ok)return fail("ADMIN_REQUIRED",admin.status);
  const code=(await context.params).code.toUpperCase();
  try {
    if(request.nextUrl.searchParams.get("mode")==="manual"){
      const r=await roster(prisma,code);
      return NextResponse.json({revision:r.revision,players:r.participants.map(p=>({team:p.team,id:p.userId,
        name:p.user.riotAccount?p.user.riotAccount.gameName+"#"+p.user.riotAccount.tagLine:p.user.discordAccount?.username??p.userId}))},{headers:{"Cache-Control":"no-store"}});
    }
    const preview=await loadRankSettlement(code);
    return NextResponse.json({ok:true,code,status:"READY_TO_SETTLE",winner:preview.winner,
      wins:preview.wins,sets:preview.sets.map(s=>({set:s.set,winner:s.winner,verifiedBy:s.verifiedBy})),
      suggestedMvp:preview.suggestedMvp,suggestedAce:preview.suggestedAce,
      players:preview.playerRatings},{headers:{"Cache-Control":"no-store"}});
  }catch(e){return fail(err(e),409)}
}

export async function POST(request:NextRequest,context:Params){
  const admin=await requireAdmin(request);
  if(!admin.ok)return fail("ADMIN_REQUIRED",admin.status);
  let body:{mode?:string;winner?:"A"|"B";revision?:string;confirm?:boolean;mvpUserId?:string;aceUserId?:string};
  try {body=await request.json()}catch{return fail("INVALID_JSON",400)}
  if(body.confirm!==true)return fail("ADMIN_CONFIRM_REQUIRED",400);
  const code=(await context.params).code.toUpperCase();
  try {
    const manual=body.mode==="manual";
    const winner=body.winner;
    if(manual&&winner!=="A"&&winner!=="B")return fail("승리 팀을 선택하세요.",400);
    const tracked=manual?null:await loadRankSettlement(code);
    const finishedAt=new Date();
    const result=await prisma.$transaction(async tx=>{
      async function manualInfo(){
        await tx.$queryRaw`SELECT id FROM "Scrim" WHERE code=${code} FOR UPDATE`;
        await tx.$queryRaw`SELECT p.id FROM "ScrimParticipant" p JOIN "Scrim" s ON s.id=p."scrimId" WHERE s.code=${code} ORDER BY p.id FOR UPDATE OF p`;
        const r=await roster(tx,code);
        if(r.revision!==body.revision)throw new Error("팀 배정이 바뀌었습니다. 새로고침 후 확인하세요.");
        return {...r,winner:winner!,loser:winner==="A"?"B":"A",sets:[],wins:null,suggestedMvp:null,suggestedAce:null};
      }
      const info=tracked??await manualInfo();
      const mvp=manual?null:body.mvpUserId??info.suggestedMvp;
      const ace=manual?null:body.aceUserId??info.suggestedAce;
      if(!manual&&(!info.participants.some(p=>p.userId===mvp&&p.team===info.winner)||
         !info.participants.some(p=>p.userId===ace&&p.team===info.loser)))throw new Error("INVALID_MVP_OR_ACE");
      // 조건부 상태 변경이 정산 작업 전체의 중복 실행을 방지함.
      const lock=await tx.scrim.updateMany({where:{id:info.scrim.id,type:"RANKED",...(manual?{}:{status:"IN_PROGRESS" as const})},
        data:{status:"FINISHED",finishedAt}});
      if(lock.count!==1)throw new Error("ALREADY_SETTLED_OR_STATUS_CHANGED");
      const records=[];
      for(const p of info.participants){
        const win=p.team===info.winner;
        const isMvp=p.userId===mvp,isAce=p.userId===ace;
        await tx.defenseStats.upsert({where:{userId:p.userId},create:{userId:p.userId},update:{}});
        await tx.$queryRaw`SELECT "userId" FROM "DefenseStats" WHERE "userId"=${p.userId} FOR UPDATE`;
        const [stats,defense]=await Promise.all([
          tx.userStats.findUnique({where:{userId:p.userId}}),
          tx.defenseStats.findUnique({where:{userId:p.userId}}),
        ]);
        const shopEffect=await applyShopSettlementEffects(tx,info.scrim.id,p.userId,win,stats?.tierScore??0);
      const rank=applyRankResult(stats?.tierScore??0,win,defense?.tickets??0);
      if(shopEffect.shield&&!win){rank.after=rank.before;rank.usedTicket=false;rank.afterRank=getRank(rank.after);}
      if(shopEffect.double&&win){rank.after=Math.min(MAX_SHIELDS,rank.before+2);rank.afterRank=getRank(rank.after);}
        const protection=applyProtection(defense?.progress??0,
          (defense?.tickets??0)-(rank.usedTicket?1:0),5+(isMvp?50:0)+(isAce?25:0));
        const streak=win?(stats?.currentStreak??0)+1:0;
        const [wins,losses]=[(stats?.wins??0)+(win?1:0),(stats?.losses??0)+(win?0:1)];
        await tx.userStats.upsert({where:{userId:p.userId},create:{userId:p.userId,wins,losses,
          currentStreak:streak,bestStreak:Math.max(stats?.bestStreak??0,streak),tierScore:rank.after},
          update:{wins,losses,currentStreak:streak,bestStreak:Math.max(stats?.bestStreak??0,streak),tierScore:rank.after}});
        await tx.defenseStats.upsert({where:{userId:p.userId},create:{userId:p.userId,progress:protection.progress,tickets:protection.tickets},
          update:{progress:protection.progress,tickets:protection.tickets}});
        const reward=win?500:250;
        await tx.wallet.upsert({where:{userId:p.userId},create:{userId:p.userId,balance:BigInt(reward)},
          update:{balance:{increment:BigInt(reward)}}});
        await tx.walletTransaction.create({data:{userId:p.userId,scrimId:info.scrim.id,
          amount:BigInt(reward),type:win?"SCRIM_WIN":"SCRIM_LOSS",
          idempotencyKey:`RANKED_BO3:${info.scrim.id}:${p.userId}`,
          description:`${code} BO3 ${win?"승리":"패배"} 보상`,createdById:admin.user.id}});
        await tx.scrimParticipant.update({where:{id:p.id},data:{isMvp,isAce}});
        const halloweenBoxes=await grantHalloweenBox(tx,info.scrim.id,p.userId,finishedAt);
      records.push({halloweenBoxes,userId:p.userId,discordUserId:p.user.discordAccount?.discordUserId??null,
          team:p.team,win,oldScore:rank.before,newScore:rank.after,
          oldRank:getRank(rank.before),newRank:getRank(rank.after),usedTicket:rank.usedTicket,
          progress:protection.progress,tickets:protection.tickets,earnedTicket:protection.earned,
          coins:reward,isMvp,isAce});
      }
      for(const set of info.sets){
        await tx.game.upsert({where:{scrimId_gameNumber:{scrimId:info.scrim.id,gameNumber:set.set}},
          create:{scrimId:info.scrim.id,gameNumber:set.set,status:"FINISHED",winnerTeam:set.winner,finishedAt},
          update:{status:"FINISHED",winnerTeam:set.winner,finishedAt}});
      }
      await tx.adminAuditLog.create({data:{adminId:admin.user.id,action:"RANKED_SETTLED",targetType:"Scrim",
        targetId:info.scrim.id,reason:`${code} ${manual?"팀 승패 수동":"BO3 운영자 승인"} 정산`,
        afterData:{code,source:manual?"ADMIN_TEAM_RESULT":"ADMIN_TRACKER_RESULT",winner:info.winner,wins:info.wins,sets:info.sets.map(s=>({set:s.set,winner:s.winner})),
          mvpUserId:mvp,aceUserId:ace,participants:records}}});
      return {winner:info.winner,wins:info.wins,participants:records};
    },{maxWait:10000,timeout:60000});
    try{revalidatePath("/ranking");revalidatePath("/matches/result");}catch(e){console.warn("RANKED_REVALIDATE_WARN",err(e));}
    return NextResponse.json({ok:true,status:"FINISHED",...result});
  }catch(e){
    console.error("RANKED_SETTLEMENT",err(e));
    const message=err(e);
    return fail(message, /ALREADY_SETTLED|STATUS_CHANGED|UNIQUE|P2002/.test(message)?409:400);
  }
}

// NAEGUN_SHOP_V1
