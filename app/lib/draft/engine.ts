export type Player={id:string;discordId:string;name:string;avatar:string;background?:string;frame:string|null;tier:string;rank:string;rankImage?:string;evaluation:string;stars?:string;position:string;power:number;gameName?:string;tagLine?:string;mainPosition?:string;subPosition?:string};
export type Ban={id:string;name:string;image:string;round:number};
export type Chat={id:number;userId:string;name:string;text:string;team:number|null;at:number};
export type Room={code:string;scrimId:string|null;demoOwner:string|null;players:Player[];captains:string[];teams:string[][];first:number;blue:number;phase:'WAITING'|'DRAW'|'SIDE'|'PICK'|'BAN'|'REVEAL'|'DONE';deadline:number;turn:number;revision:number;presence:Record<string,number>;bans:(Ban|null)[];chat:Chat[];lastChat:Record<string,number>;returnUrl:string;rosterDirty?:boolean;teamsSaved?:boolean};
export const BAN_SECONDS=120;
export function isConnected(r:Room,id:string,now:number){
 if(!r.players.some(p=>p.id===id))return false;
 // Practice bots are online only after the human owner enters.
 if(r.demoOwner&&id!==r.demoOwner)return (r.presence[r.demoOwner]??0)>now-15000;
 return (r.presence[id]??0)>now-15000;
}
export function connectedCount(r:Room,now:number){return r.players.filter(p=>isConnected(r,p.id,now)).length}
export const TURNS=[{first:true,count:1},{first:false,count:2},{first:true,count:2},{first:false,count:2},{first:true,count:1}];
export function currentTeam(r:Room){return TURNS[r.turn]?.first?r.first:1-r.first}
export function remaining(r:Room){return r.players.filter(p=>!r.teams.flat().includes(p.id))}
export function makeRoom(code:string,players:Player[],scrimId:string|null,demoOwner:string|null,returnUrl:string):Room{
 if(players.length!==10||new Set(players.map(p=>p.id)).size!==10)throw Error('참가자 10명이 필요합니다.');
 const sorted=[...players].sort((a,b)=>b.power-a.power||a.id.localeCompare(b.id));
 const captains=demoOwner?[demoOwner,players.find(p=>p.id!==demoOwner)!.id]:sorted.slice(0,2).map(p=>p.id);
 return {code,scrimId,demoOwner,players,captains,teams:captains.map(id=>[id]),first:0,blue:0,phase:'WAITING',deadline:0,turn:0,revision:0,presence:{},bans:[null,null],chat:[],lastChat:{},returnUrl};
}
export function pick(r:Room,ids:string[],now:number){
 const available=new Set(remaining(r).map(p=>p.id));
 if(ids.length!==TURNS[r.turn].count||new Set(ids).size!==ids.length||ids.some(id=>!available.has(id)))throw Error('선택할 인원을 다시 확인해주세요.');
 r.teams[currentTeam(r)].push(...ids);r.turn++;
 // NGG_NO_BAN_PICK_V1: 밴 금지 챔피언 선택 단계 없이 바로 완료한다.
 if(r.turn===TURNS.length){r.phase='DONE';r.deadline=0}else{r.phase='PICK';r.deadline=now+60000}
}
export function advance(r:Room,now:number,random:()=>number){
 if(r.phase==='WAITING'&&connectedCount(r,now)>=9){
  r.first=random()<.5?0:1;r.phase='DRAW';r.deadline=now+5000;return;
 }
 if(r.phase==='BAN'||r.phase==='REVEAL'){r.phase='DONE';r.deadline=0;return}
 if(!r.deadline||now<r.deadline)return;
 if(r.phase==='DRAW'){r.phase='SIDE';r.deadline=now+10000}
 else if(r.phase==='SIDE'){r.blue=random()<.5?0:1;r.phase='PICK';r.deadline=now+60000}
 else if(r.phase==='PICK'){
  const pool=remaining(r).map(p=>p.id),ids:string[]=[];
  while(ids.length<TURNS[r.turn].count)ids.push(pool.splice(Math.floor(random()*pool.length),1)[0]);
  pick(r,ids,now);
 }
}
export function act(r:Room,userId:string,body:{action:string;revision?:number;ids?:string[];side?:string;text?:string;ban?:Ban},now:number){
 if(!r.players.some(p=>p.id===userId))throw Error('참가자만 이용할 수 있습니다.');
 const team=r.captains.indexOf(userId);
 if(body.action==='HEARTBEAT'){r.presence[userId]=now;return}
 if(body.action==='CHAT'){
  const text=String(body.text??'').trim().slice(0,180);if(!text)return;
  if(now-(r.lastChat[userId]??0)<1000)throw Error('채팅은 1초에 한 번 보낼 수 있습니다.');
  const privateChat=['BAN','REVEAL','DONE'].includes(r.phase);
  r.chat.push({id:(r.chat.at(-1)?.id??0)+1,userId,name:r.players.find(p=>p.id===userId)!.name,text,team:privateChat?r.teams.findIndex(t=>t.includes(userId)):null,at:now});r.chat=r.chat.slice(-80);r.lastChat[userId]=now;return;
 }
 if(body.revision!==r.revision)throw Error('진행 상태가 변경되었습니다. 다시 선택해주세요.');
 if(r.phase==='SIDE'&&body.action==='SIDE'&&team===r.first){
  if(!['BLUE','RED'].includes(body.side??''))throw Error('진영을 선택해주세요.');
  r.blue=body.side==='BLUE'?team:1-team;r.phase='PICK';r.deadline=now+60000;
 }else if(r.phase==='PICK'&&body.action==='PICK'&&team===currentTeam(r))pick(r,body.ids??[],now);
 else if(r.phase==='BAN'&&body.action==='BAN'&&team>=0&&body.ban){
  if(r.bans[team])throw Error('이미 확정했습니다.');r.bans[team]=body.ban;
  if(r.bans.every(Boolean)){r.phase='REVEAL';r.deadline=now+10000}
 }else throw Error('지금 선택할 권한이 없습니다.');
 r.revision++;
}
export function visible(r:Room,userId:string){
 const team=r.teams.findIndex(t=>t.includes(userId));
 return {...r,lastChat:undefined,chat:r.chat.filter(c=>c.team===null||c.team===team),bans:r.phase==='BAN'?r.bans.map((b,i)=>i===team?b:null):r.bans,banReady:r.bans.map(Boolean),me:userId,serverTime:Date.now()};
}
