import {prisma} from '@/app/lib/prisma';
import {load,state} from './server';
import type {Room} from './engine';
export async function draftResult(code:string){
 const rows=await prisma.$queryRaw<{state:Room}[]>`SELECT "state" FROM "NgTeamDraft" WHERE "code"=${code}`;
 let r=rows[0]?.state;if(!r||r.demoOwner)return null;
 if(r.rosterDirty){try{r=await load(code);if(r.revision<=rows[0].state.revision)return {phase:'WAITING',ready:false,blue:[],red:[],bans:[]};}catch{return {phase:'WAITING',ready:false,blue:[],red:[],bans:[]};}if(r.rosterDirty)return {phase:'WAITING',ready:false,blue:[],red:[],bans:[]};}
 if((r.deadline&&Date.now()>=r.deadline)||(!r.teamsSaved&&['BAN','REVEAL','DONE'].includes(r.phase))){await state(code,r.captains[0]);r=(await prisma.$queryRaw<{state:Room}[]>`SELECT "state" FROM "NgTeamDraft" WHERE "code"=${code}`)[0].state;}
 const members=(index:number)=>r!.teams[index].map((id,i)=>{const p=r!.players.find(p=>p.id===id)!;return {userId:id,discordUserId:p.discordId,name:p.name,gameName:p.gameName,tagLine:p.tagLine,mainPosition:p.mainPosition,subPosition:p.subPosition,assignedPosition:['TOP','JUNGLE','MID','ADC','SUPPORT'][i]}});
 return {phase:r.phase,ready:r.teams.every(t=>t.length===5),blue:members(r.blue),red:members(1-r.blue),bans:['REVEAL','DONE'].includes(r.phase)?r.bans:[]};
}
