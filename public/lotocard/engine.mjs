// Local practice engine. No wallet, ranked result or reward writes.
// v0.6 card tables; latest UI rule: 5 central + 1 side per player.
export const MAIN_CAP = 5, SIDE_CAP = 1;
export function validateDeck(deck, cards) {
  if (!Array.isArray(deck) || deck.length !== 12 || new Set(deck).size !== 12 || deck.some(n => !cards[n])) return '중복 없이 12장을 선택하세요.';
  const list=deck.map(n=>cards[n]);
  if(list.filter(c=>c.kind==='champion').length!==7 || list.filter(c=>c.kind==='skill').length!==4 || list.filter(c=>c.kind==='spell').length!==1) return '챔피언 7장 · 스킬 4장 · 스펠 1장이 필요합니다.';
  if(list.filter(c=>c.rarity==='영웅').length>2 || list.filter(c=>c.rarity==='전설').length>1) return '영웅은 최대 2장, 전설은 최대 1장입니다.';
  return '';
}
export class Game {
  constructor(data, decks, {seed=Date.now(), cardLevel=1, enemyLevel=1, aiLevel=1, onEvent=()=>{}}={}) {
    this.base=Object.fromEntries([...data.champions,...data.skills,...data.spells].map(c=>[c.name,c]));
    for(const d of decks){const error=validateDeck(d,this.base);if(error)throw Error(error);}
    this.seed=seed;this.randomState=seed>>>0;this.aiLevel=aiLevel;this.onEvent=onEvent;
    this.cards=[cardLevel,enemyLevel].map(l=>Object.fromEntries(Object.values(this.base).map(c=>[c.name,{...c,...(data.levels.find(x=>x.name===c.name&&x.level===l)||{}),level:c.kind==='champion'?l:1}])));
    this.objectiveLevel=enemyLevel;this.t=0;this.uid=0;this.hp=[30,30];this.mana=[5,5];this.units=[[],[]];this.hand=[[],[]];this.queue=[[],[]];this.pending=[[],[]];this.bank=[[],[]];this.discount=[[0,0],[0,0]];this.block=[[0,0],[0,0]];this.scout=[[[],0],[[],0]];this.events=[];this.obj=null;this.finished=false;this.winner=null;
    decks.forEach((deck,p)=>{const cs=this.shuffle(deck.filter(n=>this.base[n].kind==='champion'));const rem=this.shuffle([...cs.slice(2),...deck.filter(n=>this.base[n].kind!=='champion')]);this.hand[p]=[...cs.slice(0,2),...rem.slice(0,2)];this.queue[p]=rem.slice(2);});
  }
  random(){let a=this.randomState+=0x6D2B79F5;a=Math.imul(a^a>>>15,a|1);a^=a+Math.imul(a^a>>>7,a|61);return((a^a>>>14)>>>0)/4294967296;}
  shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
  emit(type,detail={}){this.onEvent({type,t:this.t,...detail});}
  zone(p,z='main'){return this.units[p].filter(u=>u.zone===z&&u.move_until<=this.t&&u.hp>0);}
  fill(p,recruit=false){if(recruit){const cs=this.queue[p].filter(n=>this.base[n].kind==='champion').sort((a,b)=>this.base[a].cost-this.base[b].cost);if(cs.length){this.queue[p].splice(this.queue[p].indexOf(cs[0]),1);this.queue[p].unshift(cs[0]);}}while(this.hand[p].length<4&&this.queue[p].length)this.hand[p].push(this.queue[p].shift());}
  cost(p,n){return Math.max(1,this.base[n].cost-(this.base[n].kind==='champion'&&this.discount[p][1]>this.t?this.discount[p][0]:0));}
  enqueue(k,...a){this.events.push([k,a]);}
  cc(u,k,v){if(u.hp<=0||u.immune>this.t)return;if(k==='cold'){if(u.cold>this.t){u.cold=0;u.stun=Math.max(u.stun,this.t+2);u.immune=this.t+6;}else{u.cold=this.t+8;u.attack+=2;}}else if(k==='stun'){u.stun=Math.max(u.stun,this.t+v);u.immune=this.t+v+4;}else if(k==='delay'){u.attack+=v;u.immune=this.t+4;}}
  ability(u){
    if(u.zone!=='main')return false;
    const c=u.c,e=c.effect,v=c.value,p=u.owner,fs=this.zone(p),es=this.zone(1-p),front=es[0],ally=fs[0],ix=fs.indexOf(u),next=fs[ix+1];
    if(e==='selfheal'&&u.hp>=c.hp)return false;
    if(e==='heal'&&!fs.some(x=>x.hp<x.c.hp))return false;
    if(['ward','shieldnext','boost','teamshield','haste'].includes(e)&&!next)return false;
    if(['pull','swap'].includes(e)&&es.length<2||e==='hook'&&es.length<3)return false;
    const friendly=['selfheal','selfshield','heal','ward','shieldnext','shieldfront','boost','rescue','guardfront','rally','teamshield','teamguard','thorns','haste'];
    if(!friendly.includes(e)&&!es.length)return false;
    const en=(k,...a)=>this.enqueue(k,...a),hit=(x,n)=>x&&en('hit',x,n,u),shield=(x,n)=>x&&en('shield',x,n);
    switch(e){
      case 'selfheal':en('heal',u,v);break;case 'selfshield':shield(u,v);break;
      case 'heal':en('heal',[...fs].sort((a,b)=>(b.c.hp-b.hp)-(a.c.hp-a.hp))[0],v);break;
      case 'stun':case 'cold':en('cc',front,e,v);break;
      case 'stunaoe':case 'coldaoe':es.slice(0,2).forEach(x=>en('cc',x,e==='stunaoe'?'stun':'cold',v));break;
      case 'strike':hit(front,v);break;case 'snipe':hit([...es].sort((a,b)=>a.hp-b.hp)[0],v);break;case 'backstab':hit(es.at(-1),v);break;
      case 'aoe':es.slice(0,3).forEach(x=>hit(x,v));break;
      case 'drain':case 'frostdrain':case 'consume':hit(front,v+(e==='frostdrain'&&front.cold>this.t?c.combo_bonus:0));en('heal',u,v);if(e==='consume')en('cc',front,'cold',1);break;
      case 'stunpunish':hit(front,v+(front.stun>this.t?c.combo_bonus:0));break;
      case 'coldpunish':es.slice(0,3).forEach(x=>hit(x,x.cold>this.t||x.stun>this.t?v:c.fallback_damage));break;
      case 'tankbuster':hit(front,this.base[front.name].hp>=30?v:c.fallback_damage);break;
      case 'pull':en('move',es.at(-1),0,true);break;case 'hook':en('move',es.at(-2),0,true);break;
      case 'rotate':hit(front,v);if(es.length>1)en('move',front,1,true);break;
      case 'swap':es.slice(0,2).forEach(x=>hit(x,v));if(es.slice(0,2).every(x=>x.immune<=this.t))en('move',es[1],0,true);break;
      case 'ward':en('ward',next,v);break;case 'shieldnext':shield(next,v);break;case 'shieldfront':shield(ally,v);break;
      case 'boost':en('boost',next,v);break;case 'rescue':shield(ally,v);en('move',ally,99,false);break;
      case 'guardfront':en('guard',ally,v);break;case 'rally':fs.slice(0,2).forEach(x=>en('boost',x,v));break;
      case 'teamshield':fs.slice(ix+1,ix+3).forEach(x=>shield(x,v));break;case 'teamguard':fs.slice(0,3).forEach(x=>en('guard',x,v));break;
      case 'shatter':es.slice(0,3).forEach(x=>{en('strip',x,2);hit(x,v);});break;
      case 'thorns':en('thorns',u,v);break;case 'haste':fs.slice(ix+1,ix+3).forEach(x=>en('haste',x,v));break;case 'burn':en('dot',front,v,false);break;
    }
    this.emit('ability',{unit:u.id,name:u.name,effect:e});return true;
  }
  actions(p){
    if(this.finished)return [];
    const own=this.zone(p),enemy=this.zone(1-p),side=this.zone(p,'side'),es=this.zone(1-p,'side'),out=[];
    for(const name of this.hand[p]){
      const c=this.base[name];if(this.cost(p,name)>this.mana[p]+1e-9)continue;
      if(c.kind==='champion'){
        for(const [z,cap] of [['main',MAIN_CAP],['side',SIDE_CAP]]){
          if(this.units[p].filter(u=>u.zone===z).length>=cap||z==='side'&&!this.obj)continue;
          for(let pos=0;pos<=(z==='main'?own.length:0);pos++)out.push({name,zone:z,pos,target:null});
        }continue;
      }
      const e=c.effect;let ts=[];
      if(['bank','manacut','discount','scout'].includes(e))ts=[null];
      else if(e==='cycle')ts=this.hand[p].filter(n=>n!==name);
      else if(e==='recruit'&&this.queue[p].some(n=>this.base[n].kind==='champion'))ts=[null];
      else if(['raid','sidedelay'].includes(e)&&es.length)ts=[null];
      else if(e==='campguard'&&this.obj||e==='smite'&&this.obj&&side.length)ts=[null];
      else if(e==='deathdelay')ts=this.pending[1-p].filter(x=>x[1]==='death').map(x=>x[2]);
      else if(['ignite','exhaust'].includes(e))ts=[...enemy,...es];
      else if(['recall','cleanse'].includes(e))ts=[...own,...side];
      else if(e==='flash'&&own.length>1){for(const u of own)for(let pos=0;pos<own.length;pos++)if(own.indexOf(u)!==pos)out.push({name,zone:'main',pos,target:u.id});continue;}
      else if(e==='relocate')ts=[...own,...side].filter(u=>this.units[p].filter(x=>x.zone!==u.zone).length<(u.zone==='main'?SIDE_CAP:MAIN_CAP)&&(u.zone==='side'||this.obj));
      ts.forEach(u=>out.push({name,zone:'main',pos:0,target:typeof u==='object'&&u?u.id:u}));
    }return out;
  }
  play(p,a){
    if(!a||!this.actions(p).some(x=>x.name===a.name&&x.zone===a.zone&&x.pos===a.pos&&x.target===a.target))return false;
    const {name,zone:z,pos,target}=a,c=this.cards[p][name],u=this.units.flat().find(x=>x.id===target),v=c.value,en=1-p;
    this.mana[p]-=this.cost(p,name);this.hand[p].splice(this.hand[p].indexOf(name),1);
    if(c.kind==='champion'){
      this.discount[p]=[0,0];const unit={id:++this.uid,name,owner:p,zone:z,hp:c.hp,c,attack:this.t+c.interval,ability:this.t+c.cd,shield:0,shield_until:0,stun:0,immune:0,cold:0,boost:0,boost_until:0,guard:0,guard_until:0,reflect:0,reflect_until:0,exhaust:0,exhaust_until:0,noheal:0,move_until:0,dots:[]};
      const before=this.zone(p)[pos],at=z==='main'&&before?this.units[p].indexOf(before):this.units[p].length;this.units[p].splice(at,0,unit);
      this.emit('spawn',{unit:unit.id,p,name});if(z==='main'&&!this.ability(unit))unit.ability=this.t;
    }else{
      this.pending[p].push([this.t+c.cd,'card',name]);
      switch(c.effect){
        case 'cycle':if(this.hand[p].includes(target)){this.hand[p].splice(this.hand[p].indexOf(target),1);this.queue[p].push(target);}break;
        case 'bank':this.bank[p].push([this.t+12,v]);break;case 'discount':this.discount[p]=[v,this.t+20];break;case 'manacut':this.mana[en]=Math.max(0,this.mana[en]-v);break;
        case 'recruit':this.fill(p,true);break;case 'scout':this.scout[p]=[[...this.hand[en]],this.t+v];break;
        case 'recall':this.units[p].splice(this.units[p].indexOf(u),1);this.pending[p].push([this.t+15,'recall',u.name]);this.emit('recall',{unit:u.id});break;
        case 'deathdelay':{const x=this.pending[en].find(x=>x[1]==='death'&&x[2]===target);if(x)x[0]+=v;break;}
        case 'raid':this.zone(en,'side').forEach(x=>this.enqueue('hit',x,v,null));break;
        case 'sidedelay':this.zone(en,'side').forEach(x=>this.enqueue('cc',x,'delay',v));break;
        case 'campguard':this.block[en]=[v,this.t+8];break;case 'smite':this.enqueue('object',p,v);break;
        case 'ignite':this.enqueue('dot',u,v,true);break;case 'exhaust':u.exhaust=v;u.exhaust_until=this.t+15;break;
        case 'cleanse':u.stun=0;u.cold=0;u.immune=this.t+v;break;case 'flash':this.enqueue('move',u,pos,false);break;
        case 'relocate':u.zone=u.zone==='main'?'side':'main';u.move_until=this.t+3;this.emit('move',{unit:u.id});break;
      }
      this.emit('cast',{p,name,effect:c.effect,target:u?.id});
    }
    this.emit('play',{p,name});this.fill(p);return true;
  }
  resolve(){
    const events=this.events;this.events=[];const damage=new Map(),reflect=new Map(),objhits=[0,0];
    for(const[k,a]of events){const[u,v]=a;switch(k){
      case 'shield':u.shield=Math.min(u.c.shield_cap,Math.max(u.shield,v));u.shield_until=this.t+10;break;
      case 'ward':u.immune=Math.max(u.immune,this.t+v);break;case 'guard':u.guard=v;u.guard_until=this.t+8;break;
      case 'thorns':u.reflect=v;u.reflect_until=this.t+8;break;case 'boost':u.boost=Math.max(u.boost,v);u.boost_until=this.t+20;break;
      case 'haste':u.attack=Math.max(this.t+1,u.attack-v);break;case 'strip':u.shield=Math.max(0,u.shield-v);break;}
      if(['shield','ward','guard','boost','haste','thorns'].includes(k))this.emit('buff',{unit:u.id,effect:k,value:v});
    }
    for(const[k,a]of events){if(k==='hit'||k==='basic'){let[u,v,source]=a;if(u.hp<=0)continue;v=Math.max(0,v-(u.guard_until>this.t?u.guard:0));damage.set(u,(damage.get(u)||0)+v);if(source&&u.reflect_until>this.t)reflect.set(source,(reflect.get(source)||0)+u.reflect);this.emit('hit',{unit:u.id,source:source?.id,value:v,basic:k==='basic'});}else if(k==='direct'){this.hp[1-a[0]]-=a[1];this.emit('direct',{p:1-a[0],value:a[1]});}else if(k==='object'){const[p,v]=a;objhits[p]+=Math.max(0,v-(this.block[p][1]>this.t?this.block[p][0]:0));}}
    for(const[u,v]of reflect)damage.set(u,(damage.get(u)||0)+v);
    for(const[u,v]of damage){const absorbed=Math.min(u.shield,v);u.shield-=absorbed;u.hp-=v-absorbed;}
    if(this.obj&&objhits[0]+objhits[1]>0){const total=objhits[0]+objhits[1],actual=Math.min(this.obj.hp,total);[0,1].forEach(p=>this.obj.contrib[p]+=actual*objhits[p]/total);this.obj.hp-=actual;this.emit('objectHit',{value:actual});if(this.obj.hp<=0){const co=this.obj.contrib;this.reward(objhits[0]&&!objhits[1]?0:objhits[1]&&!objhits[0]?1:Math.abs(co[0]-co[1])<1e-9?null:co[0]>co[1]?0:1);}}
    for(const[k,a]of events){const[u,v]=a;if(!u||typeof u!=='object'||!u.c||u.hp<=0||!this.units[u.owner].includes(u))continue;
      if(k==='heal'&&u.noheal<=this.t){u.hp=Math.min(u.c.hp,u.hp+v);this.emit('heal',{unit:u.id,value:v});}
      else if(k==='cc'){this.cc(u,v,a[2]);this.emit('cc',{unit:u.id,effect:v});}
      else if(k==='dot'){u.dots.push([this.t+2,3,v]);if(a[2])u.noheal=Math.max(u.noheal,this.t+6);this.emit('cc',{unit:u.id,effect:'burn'});}
      else if(k==='move'){if(a[2]&&u.immune>this.t)continue;const pool=this.units[u.owner];pool.splice(pool.indexOf(u),1);const before=this.zone(u.owner,u.zone)[v];pool.splice(before?pool.indexOf(before):pool.length,0,u);if(a[2])u.immune=this.t+4;this.emit('move',{unit:u.id});}
    }
    for(const p of [0,1])for(const u of [...this.units[p]])if(u.hp<=0){if(u.zone==='main')this.hp[p]-=this.t>=600?3:1;this.units[p].splice(this.units[p].indexOf(u),1);this.pending[p].push([this.t+(this.t<360?15:this.t<600?25:this.t<780?40:60),'death',u.name]);this.emit('death',{unit:u.id,p,name:u.name});}
    this.checkEnd();
  }
  reward(p){const kind=this.obj.kind;if(p!==null){if(kind==='crab')this.mana[p]=Math.min(10,this.mana[p]+2);else if(kind==='blue')this.mana[p]=Math.min(10,this.mana[p]+3);else if(kind==='red')this.zone(p).forEach(u=>{u.boost=Math.max(1,u.boost);u.boost_until=this.t+30;});this.hp[1-p]-=kind==='dragon'?3:1;}this.emit('objectiveEnd',{p,kind});this.obj=null;}
  choose(p){
    const period=this.aiLevel===1?6:this.aiLevel===2?4:2;
    this.aiNext??=[period,period];if(this.t+1e-8<this.aiNext[p])return null;this.aiNext[p]=this.t+period;
    const actions=this.actions(p);if(!actions.length)return null;
    if(this.aiLevel===1)return this.random()<.75?actions[Math.floor(this.random()*actions.length)]:null;
    const score=a=>{const c=this.cards[p][a.name],own=this.zone(p),enemy=this.zone(1-p),u=this.units.flat().find(x=>x.id===a.target);let v=-3;
      if(c.kind==='champion')v=6+c.hp/12+c.atk*c.width/c.interval*4-this.cost(p,a.name)*.4+(a.zone==='main'?(own.length<2?4:0)+(enemy.length>own.length?3:0)+(a.pos===0?(c.role==='탱커'?3:-3):0):(own.length<2?-10:0));
      else if(c.effect==='smite')v=this.obj?.hp<=5?20:-5;
      else if(c.effect==='cleanse')v=u?.stun>this.t?8:-5;
      else if(c.effect==='recall'||c.effect==='flash')v=u&&u.hp<u.c.hp*.3?5:-5;
      else if(c.effect==='relocate')v=u?.zone==='side'&&!this.obj?6:-4;
      else if(c.effect==='ignite'||c.effect==='exhaust')v=4;
      else if(c.effect==='discount')v=this.hand[p].some(n=>this.base[n].kind==='champion'&&this.base[n].cost>=4)&&own.length<5?6:-4;
      else if(c.effect==='bank')v=own.length>=enemy.length?4:-3;
      else if(c.effect==='recruit')v=own.length<3?5:0;
      else if(c.effect==='raid')v=this.zone(1-p,'side').length*4;
      else if(c.effect==='manacut')v=this.mana[1-p]>=2?3:-5;
      else if(c.effect==='deathdelay')v=enemy.length<2?4:0;
      else if(c.effect==='cycle')v=own.length>=4?2:0;
      return v+this.random()*3;};
    const ranked=actions.map(a=>[score(a),a]).sort((a,b)=>b[0]-a[0]);return ranked[0][0]>=0?ranked[0][1]:null;
  }
  tick(dt=1){
    if(this.finished)return;if(!Number.isFinite(dt)||dt<=0||dt>1)throw new RangeError("tick dt must be in (0,1]");
    const previous=this.t;this.t=Math.round((this.t+dt)*1e6)/1e6;
    const milestone=[180,360,540,720].find(t=>previous<t&&this.t>=t);
    if(milestone){const kind=milestone===180?'crab':milestone===360?(this.seed%2?'red':'blue'):'dragon';const hp=Math.floor((milestone===180?10:milestone===360?14:18)*(1+.08*(this.objectiveLevel-1))+.5);this.obj={kind,hp,max:hp,end:this.t+60,contrib:[0,0]};this.emit('objective',{kind});}
    if(previous<590&&this.t>=590)this.emit('lateWarning');
    for(const p of [0,1]){
      this.mana[p]=Math.min(10,this.mana[p]+.25*dt);
      this.pending[p]=this.pending[p].filter(x=>{if(x[0]<=this.t){this.queue[p].push(x[2]);return false;}return true;});
      this.bank[p]=this.bank[p].filter(x=>{if(x[0]<=this.t){this.mana[p]=Math.min(10,this.mana[p]+x[1]);this.emit('mana',{p,value:x[1]});return false;}return true;});this.fill(p);
      for(const u of this.units[p]){
        if(u.shield_until<=this.t)u.shield=0;
        u.dots=u.dots.filter(dot=>{if(dot[0]<=this.t){this.enqueue('hit',u,dot[2],null);dot[1]--;dot[0]+=2;}return dot[1]>0;});
        if(u.stun>this.t||u.move_until>this.t){u.attack+=dt;u.ability+=dt;continue;}
        if(u.zone==='side')u.ability+=dt;
        if(u.attack<=this.t){if(u.zone==='side'){if(this.obj){this.enqueue('object',p,u.c.atk);u.attack=this.t+u.c.interval;this.emit('attack',{unit:u.id,object:true});}}else{const es=this.zone(1-p);if(es.length){const d=Math.max(0,u.c.atk+(u.boost_until>this.t?u.boost:0)-(u.exhaust_until>this.t?u.exhaust:0));es.slice(0,u.c.width).forEach(x=>this.enqueue('basic',x,d,u));}else this.enqueue('direct',p,1);u.boost=0;u.exhaust=0;u.attack=this.t+u.c.interval;this.emit('attack',{unit:u.id});}}
        if(u.zone==='main'&&u.ability<=this.t&&this.ability(u))u.ability=this.t+u.c.cd;
      }
    }
    this.resolve();if(this.finished)return;if(this.obj&&this.t>=this.obj.end)this.reward(null);
    const a=this.choose(1);if(a)this.play(1,a);this.resolve();this.checkEnd();
  }
  checkEnd(){if(this.finished||this.hp.every(x=>x>0)&&this.t<900)return;this.finished=true;this.winner=this.hp[0]===this.hp[1]||this.hp.every(x=>x<=0)?null:this.hp[0]>this.hp[1]?0:1;this.emit('finish',{winner:this.winner});}
}
