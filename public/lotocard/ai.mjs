// 롤토카드 새 규칙의 상대 AI: 준비 단계에서 모의 전투로 선택지를 평가해 가장 좋은 것을 고른다.
import {LANES,TUNE,SPELLS,mulberry,Combat,place,upgrade,cast,costOf,endPrep} from './rules.mjs';
const clone=b=>b.map(u=>u&&{...u});
const score=(cards,mine,foe,seed,round,mod={})=>{let s=0;for(let k=0;k<2;k++){const r=new Combat(cards,[mine,foe],mulberry(seed+k*977),round,[mod,{}]).run();s+=r.dmg[1]-r.dmg[0];}return s/2;};
// p: 자기 자신, foe: 상대(마나 차단 등 효과 적용용), foeSeen: 내가 알고 있는 상대 보드. mode: smart | shuffle(배치만 무작위) | random
// eps: 실수 확률(0~1). 높을수록 쉬운 상대
export function aiPrep(cards,p,foe,foeSeen,rng,round,mode='smart',eps=0){
  const seed=Math.floor(rng()*1e9);
  for(let guard=0;guard<16;guard++){
    const opts=[],base=mode==='random'?0:score(cards,p.board,foeSeen,seed,round,p.mods);
    for(const name of new Set(p.hand)){
      if(cards[name]){if(costOf(p,cards,name)<=p.mana)for(let l=0;l<LANES;l++)if(!p.board[l])opts.push(['place',name,l]);}
      else{const[type,kind,cost]=SPELLS[name];if(cost>p.mana)continue;
        if(type==='instant'){if(!p.mods.instant)opts.push(['instant',name,null]);}
        else if(kind==='push'){if(!p.mods.push)for(let l=0;l<LANES;l++)if(foeSeen[l])for(const d of[-1,1])if(l+d>=0&&l+d<LANES&&!foeSeen[l+d])opts.push(['cast',name,{lane:l,dir:d}]);}
        else opts.push(['cast',name,null]);}
    }
    for(let l=0;l<LANES;l++){const u=p.board[l];if(u&&u.star<3&&cards[u.name].cost<=p.mana)opts.push(['up',null,l]);}
    if(!opts.length)break;
    let pick;
    if(mode==='random'||(eps&&rng()<eps))pick=opts[Math.floor(rng()*opts.length)];
    else{let best=-1e9;for(const o of opts){let s;
        if(o[0]==='cast'||o[0]==='instant'){const kind=SPELLS[o[1]][1],champs=p.hand.filter(n=>cards[n]);
          if(kind==='draw')s=base+(champs.length<2?1.5:.2);else if(kind==='bank')s=base+(round<=6?1.8:.3);else if(kind==='discount')s=base+(champs.some(n=>cards[n].cost>p.mana-1&&cards[n].cost-3<=p.mana-1)?2.5:-1);else if(kind==='manacut')s=base+1.5;
          else{const mod={...p.mods};if(kind==='raid')mod.raid=(mod.raid||0)+3;else if(kind==='guard')mod.guard=true;else if(kind==='push')mod.push=o[2];else mod.instant=kind;s=score(cards,p.board,foeSeen,seed,round,mod)-.3*SPELLS[o[1]][2];}
        }else{const b=clone(p.board);if(o[0]==='place')b[o[2]]={name:o[1],star:1};else b[o[2]].star++;s=score(cards,b,foeSeen,seed,round,p.mods);}
        s+=rng()*.01;if(s>best){best=s;pick=o;}}
      if((pick[0]==='cast'||pick[0]==='instant')&&best<base+.2)pick=opts.filter(o=>o[0]==='place'||o[0]==='up').sort(()=>rng()-.5)[0]||null;
      if(!pick)break;}
    if(pick[0]==='place'){let lane=pick[2];if(mode==='shuffle'){const free=[];for(let l=0;l<LANES;l++)if(!p.board[l])free.push(l);lane=free[Math.floor(rng()*free.length)];}place(p,cards,pick[1],lane);}
    else if(pick[0]==='cast')cast(p,foe,pick[1],pick[2]);
    else if(pick[0]==='instant'){p.hand.splice(p.hand.indexOf(pick[1]),1);p.mana-=SPELLS[pick[1]][2];p.mods.instant=SPELLS[pick[1]][1];}
    else upgrade(p,cards,pick[2]);
  }
  endPrep(p);
}
