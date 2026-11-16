// 롤토카드 새 규칙 (시험판): 라운드제 · 라인 5개 · 놓은 자리 고정 · 인접 효과 · 특성 · 강화 · 준비 주문/순간 주문
// 화면과 무관한 순수 규칙. 브라우저와 Node 양쪽에서 쓴다.
export const LANES=5,COMBAT_T=12,DT=0.1;
export const mulberry=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
export const TUNE={
  role:{'탱커':{hp:[9,5.5],atk:[.9,.4],int:2.1},'전사':{hp:[6,4],atk:[1.2,.7],int:1.9},'딜러':{hp:[3,2.6],atk:[1.6,1.1],int:1.7},'지원':{hp:[5,3.2],atk:[.7,.45],int:2.0}},
  star:[1,1.6,2.5],manaStart:4,manaMax:10,carry:2,moveCost:1,splash:.5,skillAt:[3.5,5.5],sudden:9,face:.09,heroHp:36,
  adjAtk:.4,adjHeal:.5,adjShield:3,adjHaste:.25,bond:.08,
};
// 기존 스킬 효과 34종 → 새 규칙의 동작: [동작, 배율]
const SKILL={selfheal:['healSelf',2.2],selfshield:['shieldSelf',2],heal:['healAlly',2.4],stun:['stun',1.8],cold:['slow',3.5],stunaoe:['stunAoe',1.2],coldaoe:['slowAoe',3],
  strike:['nuke',2.4],snipe:['nukeLow',2.2],backstab:['nukeLow',2.6],aoe:['nukeAoe',1.4],drain:['drain',2],frostdrain:['drain',1.8],consume:['drain',2.2],stunpunish:['nuke',2.6],coldpunish:['nuke',2.4],tankbuster:['nukeHigh',2.8],
  pull:['pull',1],hook:['pull',1],rotate:['nuke',2],swap:['nukeAoe',1.2],ward:['shieldAlly',2],shieldnext:['shieldAlly',2],shieldfront:['shieldAlly',2.2],boost:['buff',1],rescue:['shieldAlly',2.4],guardfront:['shieldAlly',2],rally:['buffAll',.5],teamshield:['shieldAll',1],teamguard:['shieldAll',1.1],thorns:['shieldSelf',2.4],haste:['hasteAll',1],shatter:['nukeAoe',1.5],burn:['burn',2.4]};
export const SKILL_TEXT={healSelf:'자신의 체력을 회복',shieldSelf:'자신에게 보호막',healAlly:'가장 다친 아군을 치유',stun:'정면의 적을 기절',slow:'정면의 적을 둔화',stunAoe:'정면과 양옆의 적을 기절',slowAoe:'모든 적을 둔화',nuke:'정면의 적에게 큰 피해',nukeLow:'체력이 가장 낮은 적에게 큰 피해',nukeHigh:'체력이 가장 높은 적에게 큰 피해',nukeAoe:'모든 적에게 피해',drain:'정면의 적에게 피해를 주고 그만큼 회복',burn:'정면의 적에게 화상',pull:'다른 라인의 적을 내 정면으로 끌어옴',shieldAlly:'가장 다친 아군에게 보호막',shieldAll:'모든 아군에게 보호막',buff:'공격력이 가장 높은 아군을 강화',buffAll:'모든 아군의 공격력 증가',hasteAll:'모든 아군의 공격 속도 증가'};
export const KW_TEXT={taunt:['도발','양옆 라인의 적도 이 카드를 먼저 공격'],first:['선공','전투 시작 즉시 한 번 공격'],sniper:['저격','정면이 비면 체력이 가장 낮은 적을 공격'],aoe:['광역','공격이 양옆 라인의 적에게도 절반의 피해'],lifesteal:['흡혈','준 피해의 절반만큼 회복'],barrier:['보호막','첫 피해를 한 번 무시']};
export const ADJ_TEXT={atk:'양옆 아군의 공격력 +40%',heal:'양옆 아군을 전투 내내 치유',shield:'양옆 아군에게 전투 시작 시 보호막',haste:'양옆 아군의 공격 속도 +25%'};
const ADJ={heal:'heal',ward:'shield',shieldfront:'shield',guardfront:'shield',teamguard:'shield',boost:'atk',haste:'haste'};
const keywords=c=>{const k=new Set();if(c.role==='탱커')k.add('taunt');if(['snipe','backstab','tankbuster'].includes(c.effect)||c.theme==='저격')k.add('sniper');if(['aoe','stunaoe','coldaoe','shatter','swap'].includes(c.effect))k.add('aoe');if(['strike','backstab','stunpunish'].includes(c.effect)||c.theme==='속공')k.add('first');if(['drain','frostdrain','consume'].includes(c.effect))k.add('lifesteal');if(['selfshield','thorns'].includes(c.effect))k.add('barrier');return k;};
export function buildCards(data){const out={};for(const c of data.champions){const r=TUNE.role[c.role]||TUNE.role['전사'];out[c.name]={name:c.name,cost:c.cost,role:c.role,theme:c.theme,effect:c.effect,hp:Math.round(r.hp[0]+r.hp[1]*c.cost),atk:+(r.atk[0]+r.atk[1]*c.cost).toFixed(1),int:r.int,kw:keywords(c),skill:SKILL[c.effect]||['nuke',2],adj:c.role==='지원'?(ADJ[c.effect]||'atk'):null};}return out;}
// 특성 시너지 [2명, 4명]
const TRAIT={'빙결':[s=>s.foeSlow=1.15,s=>s.openFreeze=1.5],'방어':[s=>{s.armor=1;s.atkBonus=1.2;},s=>{s.openBarrier=true;s.atkBonus=1.4;}],'속공':[s=>s.haste=.92,s=>s.allFirst=true],'저격':[s=>s.sniperBonus=.4,s=>s.execute=true],
  '기절':[s=>s.stunBonus=.5,s=>s.openStun=1],'광역':[s=>s.splash=.75,s=>s.splash=1],'기본':[s=>s.hpBonus=1.1,s=>s.hpBonus=1.25],'오브젝트':[s=>{s.atkBonus=1.2;s.hpBonus=1.1;},s=>{s.atkBonus=1.4;s.hpBonus=1.2;}]};
export const TRAIT_TEXT={'빙결':['적 전체 공격 속도 감소','전투 시작 시 정면의 적을 빙결'],'방어':['받는 피해 1 감소, 공격력 +20%','전투 시작 시 모든 아군 보호막'],'속공':['아군 전체 공격 속도 증가','모든 아군이 선공'],'저격':['저격 피해 증가','체력 절반 이하인 적에게 저격 피해 1.5배'],'기절':['기절 시간 증가','전투 시작 시 정면의 적을 기절'],'광역':['광역 피해 75%','광역 피해 100%'],'기본':['아군 체력 +10%','아군 체력 +25%'],'오브젝트':['공격력 +20%, 체력 +10%','공격력 +40%, 체력 +20%']};
export const traitCount=(cards,board)=>{const n={};board.forEach(u=>{if(u)n[cards[u.name].theme]=(n[cards[u.name].theme]||0)+1;});return n;};
// 주문: [분류, 동작, 비용, 설명]. prep=준비 주문, instant=순간 주문(전투 중 1회, 남겨 둔 마나로 사용)
export const SPELLS={
  '전술 교체':['prep','draw',1,'카드 2장을 뽑습니다.'],'긴급 징집':['prep','draw',1,'카드 2장을 뽑습니다.'],'마나 비축':['prep','bank',1,'다음 라운드에 마나 3을 더 얻습니다.'],'지원 예약':['prep','discount',1,'이번 라운드에 놓는 다음 챔피언의 비용이 3 줄어듭니다.'],
  '보급 차단':['prep','manacut',2,'상대의 다음 라운드 마나가 2 줄어듭니다.'],'야영지 습격':['prep','raid',3,'이번 전투가 끝날 때 상대 본체에 3 피해를 줍니다.'],'측면 교란':['prep','push',2,'상대 챔피언 하나를 옆의 빈 라인으로 밀어냅니다.'],'캠프 봉쇄':['prep','guard',2,'이번 전투에서 내 본체가 받는 피해가 절반이 됩니다.'],
  '점멸':['instant','flash',1,'전투 중: 아군 하나를 옆의 빈 라인으로 옮깁니다.','ally'],'점화':['instant','ignite',2,'전투 중: 적 하나를 불태워 계속 피해를 줍니다.','foe'],'탈진':['instant','exhaust',2,'전투 중: 적 하나의 공격력을 크게 낮춥니다.','foe'],'정화':['instant','cleanse',2,'전투 중: 아군 하나의 상태 이상을 풀고 체력 8을 회복합니다.','ally'],'강타':['instant','smite',2,'전투 중: 적 하나에게 6 피해를 줍니다.','foe'],
};
export class Player{
  constructor(deck,rng){this.hp=TUNE.heroHp;this.next=0;this.discount=0;this.mods={};this.left=0;this.mana=0;this.deck=[...deck];for(let i=this.deck.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[this.deck[i],this.deck[j]]=[this.deck[j],this.deck[i]];}this.hand=this.deck.splice(0,4);this.board=Array(LANES).fill(null);}
}
export function startRound(p,round){p.maxMana=Math.min(TUNE.manaMax,TUNE.manaStart+round-1);p.mana=Math.max(0,p.maxMana+Math.min(TUNE.carry,p.left)+p.next);p.next=0;p.discount=0;p.mods={};if(round>1&&p.deck.length)p.hand.push(p.deck.shift());}
export const costOf=(p,cards,name)=>cards[name]?Math.max(1,cards[name].cost-p.discount):SPELLS[name][2];
export function place(p,cards,name,lane){const c=cards[name],i=p.hand.indexOf(name),cost=costOf(p,cards,name);if(!c||i<0||p.board[lane]||cost>p.mana)return false;p.hand.splice(i,1);p.mana-=cost;p.discount=0;p.board[lane]={name,star:1};return true;}
export function upgrade(p,cards,lane){const u=p.board[lane];if(!u||u.star>=3||cards[u.name].cost>p.mana)return false;p.mana-=cards[u.name].cost;u.star++;return true;}
export function move(p,from,to){if(!p.board[from]||p.board[to]||TUNE.moveCost>p.mana)return false;p.mana-=TUNE.moveCost;p.board[to]=p.board[from];p.board[from]=null;return true;}
// 준비 주문 사용. 순간 주문은 여기서 쓰지 않는다(전투 중 Combat.instant).
export function cast(p,foe,name,arg){const sp=SPELLS[name],i=p.hand.indexOf(name);if(!sp||sp[0]!=='prep'||i<0||sp[2]>p.mana)return false;const kind=sp[1];if(kind==='push'&&!arg)return false;
  p.hand.splice(i,1);p.mana-=sp[2];
  if(kind==='draw'){for(let k=0;k<2&&p.deck.length;k++)p.hand.push(p.deck.shift());}else if(kind==='bank')p.next+=3;else if(kind==='discount')p.discount=3;else if(kind==='manacut')foe.next-=2;else if(kind==='raid')p.mods.raid=(p.mods.raid||0)+3;else if(kind==='guard')p.mods.guard=true;else if(kind==='push')p.mods.push=arg;
  return true;}
export const endPrep=p=>{p.left=p.mana;};
export const statsOf=(cards,name,star)=>{const c=cards[name],m=TUNE.star[star-1];return{hp:Math.round(c.hp*m),atk:+(c.atk*m).toFixed(1)};};
// 전투. step()으로 0.1초씩 진행하며, events 에 화면이 재생할 사건이 쌓인다.
export class Combat{
  constructor(cards,boards,rng,round=1,mods=[{},{}],record=false){
    this.cards=cards;this.rng=rng;this.round=round;this.mods=mods;this.time=0;this.done=false;this.events=record?[]:null;this.dmg=[0,0];this.fired=false;this.used=[false,false];
    this.boost=round>=TUNE.sudden?1+(round-TUNE.sudden+1)*.5:1;
    const side=this.side=[0,1].map(s=>{const st={};for(const[t,n]of Object.entries(traitCount(cards,boards[s]))){if(n>=2)TRAIT[t]?.[0](st);if(n>=4)TRAIT[t]?.[1](st);}return st;});
    const U=this.U=[0,1].map(s=>boards[s].map((b,lane)=>{if(!b)return null;const c=cards[b.name],m=TUNE.star[b.star-1],st=side[s],hp=Math.round(c.hp*m*(st.hpBonus||1));
      return{id:s+':'+lane,s,lane,c,name:b.name,star:b.star,hp,max:hp,atk:c.atk*m*(st.atkBonus||1),int:c.int*(st.haste||1)*(side[1-s].foeSlow||1),t:(c.kw.has('first')||st.allFirst)?0:c.int*(.5+rng()*.5),skillAt:TUNE.skillAt[0]+rng()*(TUNE.skillAt[1]-TUNE.skillAt[0]),cast:false,stun:0,slow:0,barrier:c.kw.has('barrier')||!!st.openBarrier,shield:0,burn:0,regen:0,dealt:0,face:0,alive:true};}));
    for(const s of[0,1])for(const u of U[s])if(u)for(const d of[-1,1]){const a=U[s][u.lane+d];if(!a)continue;
      if(u.c.adj==='atk')a.atk*=1+TUNE.adjAtk;else if(u.c.adj==='heal')a.regen+=TUNE.adjHeal*TUNE.star[u.star-1];else if(u.c.adj==='shield')a.shield+=TUNE.adjShield*TUNE.star[u.star-1];else if(u.c.adj==='haste')a.int*=1-TUNE.adjHaste;
      if(a.c.theme===u.c.theme){u.atk*=1+TUNE.bond;u.max=Math.round(u.max*(1+TUNE.bond));u.hp=u.max;}}
    for(const s of[0,1]){const pu=mods[s].push;if(pu){const row=U[1-s],u=row[pu.lane],to=pu.lane+pu.dir;if(u&&to>=0&&to<LANES&&!row[to]){row[pu.lane]=null;row[to]=u;u.lane=to;this.ev({t:'move',id:u.id,lane:to,why:'push'});}}}
    for(const s of[0,1]){const st=side[s];for(const u of U[s])if(u){const f=U[1-s][u.lane];if(f&&st.openFreeze){f.stun=Math.max(f.stun,st.openFreeze);this.ev({t:'cc',id:f.id,kind:'cold'});}if(f&&st.openStun){f.stun=Math.max(f.stun,st.openStun);this.ev({t:'cc',id:f.id,kind:'stun'});}}}
  }
  ev(e){if(this.events){e.time=this.time;this.events.push(e);}}
  alive(s){return this.U[s].filter(u=>u&&u.alive);}
  all(){return[...this.U[0],...this.U[1]].filter(Boolean);}
  find(id){return this.all().find(u=>u.id===id);}
  kill(u,by){u.alive=false;u.hp=0;this.ev({t:'death',id:u.id,by});}
  hit(src,dst,amount,skill=false){if(!dst.alive)return 0;const st=this.side[dst.s];if(dst.barrier){dst.barrier=false;this.ev({t:'block',id:dst.id,src:src.id});return 0;}let d=Math.max(.5,amount-(st.armor||0));if(this.side[src.s].execute&&dst.hp<=dst.max/2&&src.c.kw.has('sniper'))d*=1.5;const ab=Math.min(dst.shield,d);dst.shield-=ab;d-=ab;dst.hp-=d;src.dealt+=d;this.ev({t:'hit',src:src.id,id:dst.id,value:Math.round(d+ab),skill});if(src.c.kw.has('lifesteal')&&d>0){src.hp=Math.min(src.max,src.hp+d*.5);}if(dst.hp<=0)this.kill(dst,src.id);return d;}
  heal(u,v,by){const before=u.hp;u.hp=Math.min(u.max,u.hp+v);if(u.hp-before>=1)this.ev({t:'heal',id:u.id,value:Math.round(u.hp-before),src:by});}
  shield(u,v,by){u.shield+=v;this.ev({t:'shield',id:u.id,value:Math.round(v),src:by});}
  faceHit(u,amount,skill=false){const d=amount*this.boost*TUNE.face;this.dmg[1-u.s]+=d;u.face+=d;this.ev({t:'face',src:u.id,side:1-u.s,value:d,skill});}
  target(u){const foes=this.alive(1-u.s);if(!foes.length)return null;const front=this.U[1-u.s][u.lane];const taunt=foes.filter(f=>f.c.kw.has('taunt')&&Math.abs(f.lane-u.lane)<=1).sort((a,b)=>Math.abs(a.lane-u.lane)-Math.abs(b.lane-u.lane))[0];if(taunt)return taunt;if(front&&front.alive)return front;if(u.c.kw.has('sniper'))return foes.reduce((a,b)=>b.hp<a.hp?b:a);return null;}
  skill(u){const[kind,m]=u.c.skill,p=u.atk*m,foes=this.alive(1-u.s),mates=this.alive(u.s),t=this.target(u),low=a=>a.reduce((x,y)=>y.hp/y.max<x.hp/x.max?y:x),stunT=1.5+(this.side[u.s].stunBonus||0);
    this.ev({t:'skill',id:u.id,kind});
    switch(kind){case 'healSelf':this.heal(u,p*2,u.id);break;case 'shieldSelf':this.shield(u,p*2,u.id);break;case 'healAlly':this.heal(low(mates),p*2.5,u.id);break;
      case 'stun':if(t){this.hit(u,t,p*.5,true);if(t.alive){t.stun=Math.max(t.stun,stunT);this.ev({t:'cc',id:t.id,kind:'stun'});}}break;
      case 'slow':if(t){this.hit(u,t,p*.6,true);if(t.alive){t.slow=Math.max(t.slow,m);this.ev({t:'cc',id:t.id,kind:'cold'});}}break;
      case 'stunAoe':foes.filter(f=>!t||Math.abs(f.lane-t.lane)<=1).forEach(f=>{this.hit(u,f,p*.4,true);if(f.alive){f.stun=Math.max(f.stun,stunT*.7);this.ev({t:'cc',id:f.id,kind:'stun'});}});break;
      case 'slowAoe':foes.forEach(f=>{this.hit(u,f,p*.3,true);if(f.alive){f.slow=Math.max(f.slow,m);this.ev({t:'cc',id:f.id,kind:'cold'});}});break;
      case 'nuke':if(t)this.hit(u,t,p,true);else this.faceHit(u,p,true);break;case 'nukeLow':if(foes.length)this.hit(u,foes.reduce((a,b)=>b.hp<a.hp?b:a),p,true);else this.faceHit(u,p,true);break;case 'nukeHigh':if(foes.length)this.hit(u,foes.reduce((a,b)=>b.max>a.max?b:a),p,true);else this.faceHit(u,p,true);break;
      case 'nukeAoe':foes.forEach(f=>this.hit(u,f,p*.7,true));break;case 'drain':if(t){const d=this.hit(u,t,p,true);this.heal(u,d,u.id);}break;case 'burn':if(t){t.burn=Math.max(t.burn,p/4);this.ev({t:'cc',id:t.id,kind:'burn'});}break;
      case 'pull':{const mine=this.U[1-u.s][u.lane],far=(!mine||!mine.alive)?foes.filter(f=>f.lane!==u.lane).sort((a,b)=>a.hp-b.hp)[0]:null;if(far){this.U[1-u.s][far.lane]=null;far.lane=u.lane;this.U[1-u.s][u.lane]=far;far.stun=Math.max(far.stun,1);this.ev({t:'move',id:far.id,lane:u.lane,why:'pull',src:u.id});}else if(t)this.hit(u,t,p*2,true);break;}
      case 'shieldAlly':this.shield(low(mates),p*2.5,u.id);break;case 'shieldAll':mates.forEach(a=>this.shield(a,p*1.2,u.id));break;
      case 'buff':{const a=mates.reduce((x,y)=>y.atk>x.atk?y:x);a.atk*=1.5;this.ev({t:'buff',id:a.id,kind:'boost',src:u.id});break;}case 'buffAll':mates.forEach(a=>{a.atk*=1.2;this.ev({t:'buff',id:a.id,kind:'boost',src:u.id});});break;case 'hasteAll':mates.forEach(a=>{a.int*=.8;this.ev({t:'buff',id:a.id,kind:'haste',src:u.id});});break;}}
  // 순간 주문. targetId 가 없으면 자동으로 고른다(AI). 성공하면 true
  instant(s,kind,targetId=null){if(this.used[s]||this.done)return false;const foes=this.alive(1-s),mates=this.alive(s),pick=(list,fn)=>targetId?list.find(u=>u.id===targetId):(list.length?list.reduce(fn):null);let t;
    if(kind==='ignite'){t=pick(foes,(a,b)=>b.atk>a.atk?b:a);if(!t)return false;t.burn=Math.max(t.burn,1.6);this.ev({t:'instant',side:s,kind,id:t.id});}
    else if(kind==='exhaust'){t=pick(foes,(a,b)=>b.atk>a.atk?b:a);if(!t)return false;t.atk*=.4;this.ev({t:'instant',side:s,kind,id:t.id});}
    else if(kind==='cleanse'){t=pick(mates,(a,b)=>b.hp/b.max<a.hp/a.max?b:a);if(!t)return false;t.stun=0;t.slow=0;t.burn=0;this.ev({t:'instant',side:s,kind,id:t.id});this.heal(t,8,null);}
    else if(kind==='smite'){t=pick(foes,(a,b)=>b.hp<a.hp?b:a);if(!t)return false;this.ev({t:'instant',side:s,kind,id:t.id});t.hp-=6;this.ev({t:'hit',src:null,id:t.id,value:6,skill:true});if(t.hp<=0)this.kill(t,null);}
    else if(kind==='flash'){t=pick(mates,(a,b)=>b.hp/b.max<a.hp/a.max?b:a);if(!t)return false;let to=-1;for(const d of[-1,1]){const l=t.lane+d;if(l>=0&&l<LANES&&!(this.U[s][l]&&this.U[s][l].alive)){to=l;break;}}if(to<0)return false;this.U[s][t.lane]=null;this.U[s][to]=t;t.lane=to;this.ev({t:'instant',side:s,kind,id:t.id});this.ev({t:'move',id:t.id,lane:to,why:'flash'});}
    else return false;
    this.used[s]=true;return true;}
  step(){if(this.done)return;const{rng}=this;
    if(!this.fired&&this.time>=4){this.fired=true;for(const s of[0,1])if(this.mods[s].instant)this.instant(s,this.mods[s].instant);}
    const order=[...this.alive(0),...this.alive(1)].sort(()=>rng()-.5);
    for(const u of order){if(!u.alive)continue;
      if(u.burn){u.hp-=u.burn*DT;if(u.hp<=0){this.kill(u,'burn');continue;}}
      if(u.regen&&u.hp<u.max)u.hp=Math.min(u.max,u.hp+u.regen*DT);
      if(u.stun>0){u.stun-=DT;continue;}if(u.slow>0)u.slow-=DT;
      if(!u.cast&&this.time>=u.skillAt){u.cast=true;this.skill(u);if(!u.alive)continue;}
      u.t-=DT*(u.slow>0?.6:1);if(u.t>0)continue;u.t+=u.int;
      const t=this.target(u);
      if(t){const a=u.atk+(u.c.kw.has('sniper')?(this.side[u.s].sniperBonus||0):0);this.ev({t:'attack',id:u.id,target:t.id});this.hit(u,t,a);if(u.c.kw.has('aoe')){const k=this.side[u.s].splash||TUNE.splash;for(const f of this.alive(1-u.s))if(f!==t&&Math.abs(f.lane-t.lane)===1)this.hit(u,f,a*k);}}
      else{this.ev({t:'attack',id:u.id,target:null});this.faceHit(u,u.atk);}}
    this.time=+(this.time+DT).toFixed(2);
    if(this.time>=COMBAT_T-1e-9)this.finish();}
  finish(){if(this.done)return;this.done=true;for(const s of[0,1]){if(this.mods[s].guard)this.dmg[s]*=.5;this.dmg[1-s]+=this.mods[s].raid||0;}
    if(this.round>=TUNE.sudden){const x=(this.round-TUNE.sudden+1)*2;this.dmg[0]+=x;this.dmg[1]+=x;this.suddenDmg=x;}
    this.result={dmg:this.dmg.map(d=>Math.round(d)),units:this.U.map((a,s)=>this.all().filter(u=>u.s===s).map(u=>({id:u.id,name:u.name,lane:u.lane,alive:u.alive,dealt:Math.round(u.dealt),face:+u.face.toFixed(1)})))};this.ev({t:'end',dmg:this.result.dmg});}
  run(){while(!this.done)this.step();return this.result;}
}
export const combat=(cards,boards,rng,round=1,mods=[{},{}])=>new Combat(cards,boards,rng,round,mods).run();
