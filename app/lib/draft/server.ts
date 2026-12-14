import {halloweenRankMap} from '@/app/lib/halloween/server';
import {rankArtwork} from '@/app/lib/halloween/catalog';
import {prisma} from '@/app/lib/prisma';
import {randomInt,randomUUID} from 'node:crypto';
import {getDiscordAvatarUrl} from '@/app/lib/discord';
import {frameImage} from '@/app/lib/naegun-shop-products';
import {tierToAbsoluteLp,baseTierLabel,absoluteLpLabel} from '@/app/lib/balance-lp';
import {getRank} from '@/app/lib/ranked-rewards';
import {getTrackerConnection} from '@/app/lib/tracker-presence';
import {getRatingSummaries,ratingText} from '@/app/lib/user-rating'; // NGG_RATING_V2
import {act,advance,makeRoom,visible,currentTeam,remaining,TURNS,type Room,type Player,type Ban} from './engine';
import {champions} from './champions';
const riotIcon=(id:number|null|undefined)=>`https://ddragon.leagueoflegends.com/cdn/16.19.1/img/profileicon/${id??29}.png`;
function demoChatDue(r:Room){return !!r.demoOwner&&['PICK','BAN'].includes(r.phase)&&Date.now()-Math.max(0,...Object.entries(r.lastChat).filter(([id])=>id!==r.demoOwner).map(([,at])=>at))>3500}
const discordDefault=(id:string)=>`https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id)>>BigInt(22))%BigInt(6))}.png`;
const rng=()=>randomInt(0,1000000)/1000000;
const cache=new Map<string,{at:number;room:Room}>();
const pending=new Map<string,Promise<Room>>();
function remember(r:Room){if(cache.size>200)cache.delete(cache.keys().next().value!);cache.set(r.code,{at:Date.now(),room:structuredClone(r)})}
export async function load(code:string){
 const hit=cache.get(code);if(hit&&Date.now()-hit.at<300)return structuredClone(hit.room);
 if(pending.has(code))return structuredClone(await pending.get(code)!);
 const task=(async()=>{const rows=await prisma.$queryRaw<{state:Room;live:string[]|null}[]>`SELECT d.state,CASE WHEN s.status IN ('CLOSED','TEAM_SELECTION') THEN ARRAY(SELECT p."userId" FROM "ScrimParticipant" p WHERE p."scrimId"=s.id AND p.status='CONFIRMED') END AS live FROM "NgTeamDraft" d LEFT JOIN "Scrim" s ON s.code=d.code WHERE d.code=${code}`;if(!rows[0])throw Error('팀 뽑기 방이 없습니다.');const old=rows[0].state;if(rows[0].live&&rows[0].live.length!==10)throw Error("명단 변경 중 · 확정 참가자 "+rows[0].live.length+"/10명. 10명이 되면 같은 링크에서 다시 시작합니다.");if(old.rosterDirty||(rows[0].live&&(rows[0].live.length!==old.players.length||rows[0].live.some(id=>!old.players.some(p=>p.id===id)))))return create(code,undefined,old.returnUrl);remember(old);return old})();
 pending.set(code,task);try{return structuredClone(await task)}finally{pending.delete(code)}
}
export async function create(code:string,ownerDiscordId?:string,returnUrl='https://discord.com/channels/@me'){
 if(!/^https:\/\/discord\.com\/channels\/[0-9@/a-z-]+$/i.test(returnUrl))returnUrl='https://discord.com/channels/@me';
 let players:Player[],scrimId:string|null=null,demoOwner:string|null=null;
 if(ownerDiscordId){
  const d=await prisma.discordAccount.findUnique({where:{discordUserId:ownerDiscordId}});if(!d)throw Error('먼저 사이트에 Discord 로그인해주세요.');
  const riot=await prisma.riotAccount.findUnique({where:{userId:d.userId},select:{profileIconId:true}});
  const equipped=await prisma.$queryRaw<{frameSku:string|null}[]>`SELECT "frameSku" FROM "NgShopStyle" WHERE "userId"=${d.userId}`;
  demoOwner=d.userId;code='T'+randomUUID().replaceAll('-','').slice(0,20).toUpperCase();
  players=Array.from({length:10},(_,i)=>({id:i?`cpu-${i}`:d.userId,discordId:i?'':d.discordUserId,name:i?i===1?'컴퓨터 팀장':`연습 팀원 ${i-1}`:d.globalName||d.username,avatar:riotIcon(i?[0,50,10001,10002,10003,10004,10005,1000,1001,1002][i]:riot?.profileIconId),background:i?`https://cdn.discordapp.com/embed/avatars/${i%6}.png`:getDiscordAvatarUrl(d)?.replace('size=128','size=512')||discordDefault(d.discordUserId),frame:i?frameImage(`frame-${i%5+1}`,'full'):frameImage(equipped[0]?.frameSku,'full'),tier:i<2?'마스터 200LP':'다이아몬드 IV 30LP',rank:'E',evaluation:'다이아몬드 IV 30LP',position:['탑','정글','미드','원딜','서포터'][i%5],power:3000-i*100}));
 }else{
  if(!/^R\d{3,}$/.test(code))throw Error('내전 코드 오류');
  const s=await prisma.scrim.findUnique({where:{code},include:{participants:{where:{status:'CONFIRMED'},include:{user:{include:{discordAccount:true,riotAccount:true,balanceProfile:true,stats:true}}}}}});
  if(!s||s.type!=='RANKED'||!['CLOSED','TEAM_SELECTION'].includes(s.status))throw Error('모집 마감 후 이용할 수 있습니다.');
  scrimId=s.id; if(s.participants.length!==10)throw Error('명단 변경 중 · 확정 참가자 '+s.participants.length+'/10명. 10명이 되면 같은 링크에서 다시 시작합니다.');
  const styles=await prisma.$queryRaw<{userId:string;frameSku:string|null}[]>`SELECT "userId","frameSku" FROM "NgShopStyle" WHERE "userId" IN (SELECT "userId" FROM "ScrimParticipant" WHERE "scrimId"=${s.id})`;
  const ratings=await getRatingSummaries(s.participants.map(p=>p.userId));
  players=s.participants.map(p=>{const d=p.user.discordAccount,r=p.user.riotAccount,b=p.user.balanceProfile;if(!d||!r)throw Error('참가자 계정 연결이 필요합니다.');const tier={tier:r.soloTier,rank:r.soloRank,lp:r.soloLp};const base=b?.evaluationBaseTier?{tier:b.evaluationBaseTier,rank:b.evaluationBaseRank,lp:b.evaluationBaseLp}:tier;const score=tierToAbsoluteLp(base);const evaluationScore=score===null?null:Math.max(0,score+Math.trunc(b?.evaluationLpOffset??0));return {id:p.userId,discordId:d.discordUserId,name:d.globalName||d.username,avatar:riotIcon(r.profileIconId),background:getDiscordAvatarUrl(d)?.replace('size=128','size=512')||discordDefault(d.discordUserId),frame:frameImage(styles.find(x=>x.userId===p.userId)?.frameSku??'','full')||null,tier:baseTierLabel(tier),rank:getRank(p.user.stats?.tierScore??0).rank,evaluation:absoluteLpLabel(evaluationScore),stars:ratingText(ratings.get(p.userId)),gameName:r.gameName,tagLine:r.tagLine,mainPosition:p.mainPosition,subPosition:p.subPosition,position:`${p.mainPosition} / ${p.subPosition}`,power:evaluationScore??-1}});
 }
 const rankStyles=await halloweenRankMap(players.filter(p=>!p.id.startsWith('cpu-')).map(p=>p.id));
 players=players.map(p=>({...p,rankImage:rankArtwork(p.rank,rankStyles.has(p.id))}));
 const room=makeRoom(code,players,scrimId,demoOwner,returnUrl);
 const saved=await prisma.$transaction(async tx=>{
  if(scrimId){const fresh=await tx.scrim.updateMany({where:{id:scrimId,status:{in:['CLOSED','TEAM_SELECTION']}},data:{status:'TEAM_SELECTION'}});if(fresh.count!==1)throw Error('내전 상태가 변경되었습니다.');}
  if(scrimId){
   const members=await tx.scrimParticipant.findMany({where:{scrimId,status:'CONFIRMED'},select:{userId:true}});
   if(members.length!==10||members.some(m=>!players.some(p=>p.id===m.userId)))throw Error('참가자 명단을 갱신 중입니다.');
  }
  const stored=await tx.$queryRaw<{state:Room}[]>`SELECT state FROM "NgTeamDraft" WHERE code=${code} FOR UPDATE`;
  const old=stored[0]?.state;
  if(old&&!old.rosterDirty&&old.players.every(p=>players.some(n=>n.id===p.id)))return old;
  if(old){if(scrimId)await tx.scrimParticipant.updateMany({where:{scrimId,team:{not:null}},data:{team:null}});room.revision=old.revision+1;room.returnUrl=old.returnUrl;
    await tx.$executeRaw`UPDATE "NgTeamDraft" SET state=${JSON.stringify(room)}::jsonb,"updatedAt"=NOW() WHERE code=${code}`;
  }else await tx.$executeRaw`INSERT INTO "NgTeamDraft"(code,state) VALUES (${code},${JSON.stringify(room)}::jsonb)`;
  return room;
 });remember(saved);return saved;
}
export async function mutate(code:string,userId:string,body:{action:string;revision?:number;ids?:string[];side?:string;text?:string;championId?:string;round?:number}){
 let ban:Ban|undefined;
 if(body.action==='BAN'){const c=(await champions()).find(c=>c.id===body.championId);if(!c||![1,2].includes(Number(body.round)))throw Error('챔피언과 라운드를 정확히 선택해주세요.');ban={...c,round:Number(body.round)}}
 const room=await prisma.$transaction(async tx=>{
  const rows=await tx.$queryRaw<{state:Room}[]>`SELECT "state" FROM "NgTeamDraft" WHERE "code"=${code} FOR UPDATE`;
  const r=rows[0]?.state;if(r?.rosterDirty)throw Error('참가자 명단을 갱신 중입니다.');if(!r||!r.players.some(p=>p.id===userId))throw Error('참가자만 이용할 수 있습니다.');
  if(r.scrimId){const s=await tx.scrim.findUnique({where:{id:r.scrimId},select:{status:true}});if(!s||!['TEAM_SELECTION','IN_PROGRESS'].includes(s.status))throw Error('내전이 종료되었거나 참가 상태가 변경되었습니다.');}
  const now=Date.now(),before=JSON.stringify([r.phase,r.turn,r.deadline]);
  if(body.action==='HEARTBEAT')act(r,userId,body,now);
  advance(r,now,rng);
  if(JSON.stringify([r.phase,r.turn,r.deadline])!==before)r.revision++;
  // Computer uses the same authoritative action rules; never touches real participants.
  if(r.demoOwner){const cpu=r.captains.find(id=>id!==r.demoOwner)!;
   if(r.phase==='SIDE'&&r.captains[r.first]===cpu&&r.deadline-now<8500)act(r,cpu,{action:'SIDE',revision:r.revision,side:'RED'},now);
   else if(r.phase==='PICK'&&r.captains[currentTeam(r)]===cpu&&r.deadline-now<58500)act(r,cpu,{action:'PICK',revision:r.revision,ids:remaining(r).slice(0,TURNS[r.turn].count).map(p=>p.id)},now);

  }
  if(body.action!=='TICK'&&body.action!=='HEARTBEAT')act(r,userId,{...body,ban},now);
  if(r.demoOwner&&r.phase==='BAN'&&ban){const cpu=r.captains.find(id=>id!==r.demoOwner)!;if(!r.bans[r.captains.indexOf(cpu)])act(r,cpu,{action:'BAN',revision:r.revision,ban:{...ban,round:ban.round===1?2:1}},now);}
  if(demoChatDue(r)){
   const unassigned=r.players.filter(p=>!r.teams.flat().includes(p.id)&&p.id!==r.demoOwner);
   const assigned=r.players.filter(p=>r.teams.flat().includes(p.id)&&p.id!==r.demoOwner);
   const count=r.chat.filter(c=>c.userId!==r.demoOwner).length;
   const group=r.phase==='BAN'?assigned.filter(p=>r.teams.findIndex(t=>t.includes(p.id))===r.teams.findIndex(t=>t.includes(r.demoOwner!))):count%2===0?unassigned:assigned;
   const candidates=group.length?group:assigned;
   const speaker=candidates[count%candidates.length];
   if(speaker){const lines=r.phase==='BAN'?['어떤 챔피언 밴 금지할까요?','저는 갈리오도 좋아요!','팀 조합 괜찮네요.']:unassigned.includes(speaker)?['저 아직 기다리고 있어요!','저는 탑이나 미드 가능해요.','저도 데려가 주세요 ㅎㅎ']:['반가워요! 잘 부탁드립니다.','우리 팀 조합 좋아 보이네요.','저는 정글도 가능합니다.'];act(r,speaker.id,{action:'CHAT',text:lines[count%lines.length]},now);}
  }
  if(r.scrimId&&!r.teamsSaved&&['BAN','REVEAL','DONE'].includes(r.phase)){
   const all=r.teams.flat();if(r.teams.some(t=>t.length!==5)||new Set(all).size!==10)throw Error('팀 구성 오류');
   const live=await tx.scrimParticipant.findMany({where:{scrimId:r.scrimId,status:'CONFIRMED'},select:{userId:true}});
   if(live.length!==10||live.some(p=>!all.includes(p.userId)))throw Error('참가자 명단이 변경되었습니다.');
   await tx.scrimParticipant.updateMany({where:{scrimId:r.scrimId,userId:{in:r.teams[r.blue]}},data:{team:'A'}});
   await tx.scrimParticipant.updateMany({where:{scrimId:r.scrimId,userId:{in:r.teams[1-r.blue]}},data:{team:'B'}});
   r.teamsSaved=true;
  }
  await tx.$executeRaw`UPDATE "NgTeamDraft" SET "state"=${JSON.stringify(r)}::jsonb,"updatedAt"=NOW() WHERE "code"=${code}`;
  return r;
 },{maxWait:3000,timeout:8000});remember(room);return visible(room,userId);
}
export async function state(code:string,userId:string){
 const r=await load(code);if(!r.players.some(p=>p.id===userId)){if(r.demoOwner)throw Error('연습 방입니다.');return visible(r,userId);}
 if(['BAN','REVEAL'].includes(r.phase)||(r.scrimId&&!r.teamsSaved&&['BAN','REVEAL','DONE'].includes(r.phase))||demoChatDue(r)||(r.deadline&&Date.now()>=r.deadline)||r.demoOwner&&['SIDE','PICK'].includes(r.phase))return mutate(code,userId,{action:'TICK'});
 return visible(r,userId);
}
export async function start(code:string){
 const r=await load(code);if(r.demoOwner||!r.scrimId||r.phase!=='DONE')throw Error('팀 뽑기를 먼저 완료해주세요.');
 const lanes=['TOP','JUNGLE','MID','ADC','SUPPORT'];
 const map=(ids:string[])=>ids.map((id,i)=>{const p=r.players.find(p=>p.id===id)!;return {userId:id,discordUserId:p.discordId,name:p.name,gameName:p.gameName,tagLine:p.tagLine,mainPosition:p.mainPosition,subPosition:p.subPosition,assignedPosition:lanes[i]}});
 const blue=map(r.teams[r.blue]),red=map(r.teams[1-r.blue]);
 await prisma.$transaction(async tx=>{
  const locked=await tx.scrim.updateMany({where:{id:r.scrimId!,status:'TEAM_SELECTION'},data:{status:'IN_PROGRESS'}});
  if(locked.count!==1){const s=await tx.scrim.findUnique({where:{id:r.scrimId!},select:{status:true}});if(s?.status==='IN_PROGRESS')return;throw Error('내전 상태가 변경되었습니다.');}
  const stored=await tx.$queryRaw<{state:Room}[]>`SELECT state FROM "NgTeamDraft" WHERE code=${code} FOR UPDATE`;if(stored[0]?.state.rosterDirty||stored[0]?.state.phase!=='DONE'||stored[0]?.state.revision!==r.revision)throw Error('팀 뽑기 상태가 변경되었습니다.');
  const live=await tx.scrimParticipant.findMany({where:{scrimId:r.scrimId!,status:'CONFIRMED'},select:{userId:true,mainPosition:true,subPosition:true,user:{select:{riotAccount:{select:{gameName:true,tagLine:true}}}}}});
  if(live.length!==10||live.some(p=>!r.players.some(x=>x.id===p.userId)))throw Error('참가자 명단이 변경되었습니다.');
  for(const member of [...blue,...red]){const p=live.find(p=>p.userId===member.userId);if(p)Object.assign(member,{gameName:p.user.riotAccount?.gameName,tagLine:p.user.riotAccount?.tagLine,mainPosition:p.mainPosition,subPosition:p.subPosition});}
  const tracker=await getTrackerConnection(r.scrimId!,r.players.map(p=>p.id),tx);if(!tracker.connected)throw Error('TRACKER_NOT_CONNECTED');
  await tx.scrimParticipant.updateMany({where:{scrimId:r.scrimId!,userId:{in:blue.map(p=>p.userId)}},data:{team:'A'}});
  await tx.scrimParticipant.updateMany({where:{scrimId:r.scrimId!,userId:{in:red.map(p=>p.userId)}},data:{team:'B'}});
  await tx.adminAuditLog.create({data:{action:'RANKED_TEAM_CONFIRMED',targetType:'Scrim',targetId:r.scrimId!,reason:'팀장 드래프트 완료 후 내전 시작',afterData:{code,blue,red,bans:r.bans,source:'captain-draft'}}});
 },{maxWait:3000,timeout:10000});return {ok:true,blue,red,status:'IN_PROGRESS',bans:r.bans};
}
