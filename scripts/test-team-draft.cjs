const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const root=process.cwd();
const ts=require(root+'/node_modules/typescript');const moduleObj={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(root+'/app/lib/draft/engine.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:moduleObj.exports,module:moduleObj,require,Date,Set,Error});
const e=moduleObj.exports;
const players=Array.from({length:10},(_,i)=>({id:'u'+i,discordId:''+i,name:'선수'+i,avatar:'https://cdn.discordapp.com/embed/avatars/'+i%6+'.png',frame:null,tier:'다이아몬드 IV 30LP',rank:'E',evaluation:'다이아몬드 IV 30LP',position:'서포터 / 상관없음',power:100-i}));
let total=0;
for(const first of [0,1]){let now=100000,r=e.makeRoom('R123',players,'s',null,'https://discord.com/channels/@me');e.act(r,'u0',{action:'HEARTBEAT'},now);e.advance(r,now,()=>first?0.9:0.1);assert.equal(r.phase,'WAITING');e.act(r,'u1',{action:'HEARTBEAT'},now);e.advance(r,now,()=>first?0.9:0.1);assert.equal(r.phase,'DRAW');now=r.deadline;e.advance(r,now,()=>.1);assert.equal(r.phase,'SIDE');assert.throws(()=>e.act(r,'u3',{action:'SIDE',side:'BLUE',revision:r.revision},now));e.act(r,r.captains[r.first],{action:'SIDE',side:'BLUE',revision:r.revision},now);
for(let i=0;i<5;i++){const team=e.currentTeam(r),ids=e.remaining(r).slice(0,e.TURNS[i].count).map(p=>p.id);const rev=r.revision;assert.throws(()=>e.act(r,r.captains[1-team],{action:'PICK',ids,revision:rev},now));e.act(r,r.captains[team],{action:'PICK',ids,revision:rev},now);assert.throws(()=>e.act(r,r.captains[team],{action:'PICK',ids,revision:rev},now));}
assert.equal(r.phase,'BAN');assert.equal(r.teams[0].length,5);assert.equal(r.teams[1].length,5);assert.equal(new Set(r.teams.flat()).size,10);
e.act(r,'u0',{action:'CHAT',text:'비밀 팀채팅'},now);assert.equal(e.visible(r,'u1').chat.length,0);assert.equal(e.visible(r,'u0').chat.length,1);
e.act(r,'u0',{action:'BAN',revision:r.revision,ban:{id:'Alistar',name:'알리스타',image:'x',round:1}},now);assert.equal(e.visible(r,'u1').bans[0],null);
e.act(r,'u1',{action:'BAN',revision:r.revision,ban:{id:'Ahri',name:'아리',image:'x',round:2}},now);assert.equal(r.phase,'REVEAL');e.advance(r,r.deadline,()=>.1);assert.equal(r.phase,'DONE');total++;
}
// Every phase times out without user action and still produces two complete teams.
let r=e.makeRoom('R124',players,'s',null,'');r.presence={u0:100000,u1:100000};e.advance(r,100000,()=>.3);for(let i=0;i<9;i++)e.advance(r,r.deadline,()=>.2);assert.equal(r.phase,'DONE');assert.equal(r.teams[0].length,5);assert.equal(r.teams[1].length,5);
console.log('PASS: both pick orders, permissions, duplicate/stale picks, team privacy, hidden bans, all timeouts, 5+5 uniqueness');
