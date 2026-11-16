// 롤토카드 새 규칙 시험판 화면: 준비 단계(배치·강화·이동·주문) → 자동 전투 재생(순간 주문) → 정산 → 다음 라운드
import {LANES,COMBAT_T,TUNE,SPELLS,SKILL_TEXT,KW_TEXT,ADJ_TEXT,TRAIT_TEXT,mulberry,buildCards,traitCount,statsOf,Player,startRound,costOf,place,upgrade,move,cast,endPrep,Combat} from './rules.mjs?v=11';
import {aiPrep} from './ai.mjs?v=11';
export const DECKS={
  '돌격':{desc:'싸고 빠른 챔피언으로 빈 라인을 찌르는 덱. 룰루 옆에 딜러를 붙이면 강해집니다.',list:['가렌','트런들','마스터 이','케이틀린','룰루','브라움','이즈리얼','점멸','강타','마나 비축','전술 교체','지원 예약']},
  '수호':{desc:'탱커로 라인을 막고 광역·빙결로 버티는 덱. 소라카 옆의 아군은 계속 치유됩니다.',list:['말파이트','세주아니','소라카','직스','애쉬','리산드라','브랜드','정화','점화','마나 비축','긴급 징집','측면 교란']},
};
export function createDuel(ctx){
  const{$,$$,esc,asset,root,sound,later,toast}=ctx;
  let cards,P,round,phase='idle',sel=null,combat=null,seenFoe,rng,speed=1,raf=0,last=0,acc=0,cursor=0,els=new Map(),myDeck,foeDeck,stats,faceShown=[0,0],slow=false,active=false,nextTimer=0;
  const clone=b=>b.map(u=>u&&{...u});
  const star=n=>'★'.repeat(n);
  const artOf=name=>ctx.art(name)?`<img class="art" src="${esc(ctx.art(name))}" alt="" draggable="false">`:`<span class="art pending-art"><small>${esc(name)}</small></span>`;
  const unitCard=(name,o)=>{const c=cards[name],st=statsOf(cards,name,o.star),hp=o.hp??st.hp;
    return `<button class="card unit" data-card="${esc(name)}" data-duel-unit="${o.id}" aria-label="${esc(name)} ${o.star}성 체력 ${hp}">${artOf(name)}<img class="frame" src="${asset('cardoutline_'+ctx.frame(name))}" alt="" draggable="false"><span class="cost hp ${hp>=10?'cost-multi':''}"><b>${hp}</b></span><span class="caption"><em>${esc(name)}</em><small class="stars">${star(o.star)}</small></span><span class="status">${Math.round(o.atk??st.atk)}</span></button>`;};
  const handCard=(name)=>{const sp=SPELLS[name],cost=costOf(P[0],cards,name),usable=phase==='prep'?(sp?sp[0]==='prep':true):(sp&&sp[0]==='instant'&&!combat?.used[0]),afford=cost<=P[0].mana;
    return `<button class="card ${sp?'tactic':''} ${sp&&sp[0]==='instant'?'instant':''} ${usable&&afford?'':'unaffordable'} ${sel?.type==='hand'&&sel.name===name?'selected':''}" data-card="${esc(name)}" data-duel-hand="${esc(name)}" aria-label="${esc(name)} 마나 ${cost}">${artOf(name)}<img class="frame" src="${asset('cardoutline_'+ctx.frame(name))}" alt="" draggable="false"><span class="cost ${cost>=10?'cost-multi':''}"><b>${cost}</b></span><span class="caption"><em>${esc(name)}</em><small>${sp?(sp[0]==='instant'?'순간 주문':'준비 주문'):cards[name].role}</small></span></button>`;};
  function describe(name,starN=1){const c=cards[name],sp=SPELLS[name];if(sp)return `<b>${esc(name)}</b> · ${sp[0]==='instant'?'순간 주문':'준비 주문'} · 마나 ${sp[2]}<p>${esc(sp[3])}</p>`;
    const st=statsOf(cards,name,starN),kw=[...c.kw].map(k=>`<b>${KW_TEXT[k][0]}</b> ${KW_TEXT[k][1]}`);
    return `<b>${esc(name)}</b> ${star(starN)} · ${c.role} · ${c.theme} 특성 · 마나 ${c.cost}<p>체력 ${st.hp} · 공격력 ${st.atk} · ${c.int}초마다 공격</p>${kw.map(k=>`<p>${k}</p>`).join('')}${c.adj?`<p><b>인접</b> ${ADJ_TEXT[c.adj]}</p>`:''}<p><b>스킬</b> (전투 중 1회) ${SKILL_TEXT[c.skill[0]]}</p><small>같은 특성끼리 붙여 놓으면 서로 강해집니다.</small>`;}
  const cell=(owner,lane)=>$(`.cell[data-owner="${owner}"][data-lane="${lane}"]`);
  const hero=p=>$(`[data-portrait="${p}"]`);
  function shell(){ctx.shell(true);const row=p=>`<div class="row" data-row="${p}"><div class="cell ghost-cell"></div>${Array.from({length:LANES},(_,i)=>`<div class="cell" data-owner="${p}" data-lane="${i}"><small>${i+1}</small></div>`).join('')}<div class="cell ghost-cell"></div></div>`;
    const res=p=>`<div class="resource" data-resource="${p}"><div class="bar mana"><span class="track"><i class="fill"></i><i class="ghost"></i><i class="edge"></i><i class="need"></i></span><span class="resource-emblem"><img src="${asset('mana')}" alt=""><b>0</b></span></div><div class="bar health"><span class="track"><i class="lag"></i><i class="fill"></i></span><span class="resource-emblem"><img src="${asset('hp')}" alt=""><b>30</b></span></div></div>`;
    const port=p=>`<div class="portrait ${p?'enemy':''}" data-portrait="${p}"><img class="avatar" src="${esc(p?ctx.art(foeDeck.list[0]):ctx.avatar())}" alt=""><img class="ring" src="${asset('userui_2')}" alt=""><strong>${p?'상대 · '+esc(foeDeck.name)+' 덱':esc(ctx.profile.name)}</strong></div>`;
    $('.scene').classList.add('duel');
    $('.scene').innerHTML=`<div class="battle-controls"><button data-duel="quit">나가기</button><button data-duel="sound">${sound.muted?'소리 켜기':'소리 끄기'}</button><button data-duel="help">규칙 보기</button><button data-duel="speed">전투 ${speed}배</button></div><div class="timer" role="status"></div><div class="traits" aria-label="특성"></div><div class="board"><div class="plane"><div class="mat"></div><div class="rows">${row(1)}${row(0)}</div></div></div><div class="foe-note"></div><div class="hudstrip">${res(0)}</div>${port(0)}<div class="opponent-strip">${res(1)}</div>${port(1)}<div class="hand"></div><div class="hint"></div><div class="fxlayer"></div><div class="practice">새 규칙 시험판 · <span class="fxstatus"></span> <span class="fxerror"></span></div>`;}
  function setBars(){for(const p of[0,1]){const r=$(`[data-resource="${p}"]`);if(!r)continue;const m=$('.mana',r),mana=Math.max(0,Math.min(10,P[p].mana));m.style.setProperty('--full',p===0?mana:Math.min(10,P[1].maxMana||0));m.style.setProperty('--frac',0);const mb=$('.resource-emblem b',m);mb.textContent=p===0?P[0].mana:(P[1].maxMana||0);mb.classList.toggle('two-digits',Number(mb.textContent)>=10);
      const live=combat&&!combat.done?combat.dmg[p]:0,hp=Math.max(0,Math.round(P[p].hp-live)),h=$('.health',r);h.style.setProperty('--amount',Math.min(100,hp/TUNE.heroHp*100)+'%');const hb=$('.resource-emblem b',h);hb.textContent=hp;hb.classList.toggle('two-digits',hp>=10);}}
  function renderTraits(){const el=$('.traits');if(!el)return;const n=traitCount(cards,P[0].board),rows=Object.entries(n).sort((a,b)=>b[1]-a[1]).map(([t,k])=>{const on=k>=4?2:k>=2?1:0,tx=TRAIT_TEXT[t];return `<div class="trait ${on?'on':''}"><b>${esc(t)} ${k}</b><span>${tx?(on===2?tx[1]:on===1?tx[0]:'2명이면 '+tx[0]):'2명부터 결속'}</span></div>`;});el.innerHTML=rows.length?`<h4>내 특성</h4>${rows.join('')}`:'';}
  function renderBoard(){els.clear();for(const p of[0,1])for(let l=0;l<LANES;l++){const c=cell(p,l);c.querySelector('.card')?.remove();c.classList.remove('can','picked');
      const b=phase==='combat'||phase==='over'?null:(p===0?P[0].board[l]:seenFoe[l]);if(b)c.insertAdjacentHTML('beforeend',unitCard(b.name,{id:p+':'+l,star:b.star}));}
    if(phase==='combat')for(const u of combat.all()){const c=cell(u.s,u.lane);c.insertAdjacentHTML('beforeend',unitCard(u.name,{id:u.id,star:u.star,hp:Math.ceil(u.hp),atk:u.atk}));els.set(u.id,c.lastElementChild);}
    markTargets();}
  function markTargets(){$$('.cell.can').forEach(c=>c.classList.remove('can'));$$('.cell.picked').forEach(c=>c.classList.remove('picked'));$$('.card.targetable').forEach(c=>c.classList.remove('targetable'));
    if(phase==='prep'){if(sel?.type==='hand'&&cards[sel.name]||sel?.type==='move')for(let l=0;l<LANES;l++)if(!P[0].board[l])cell(0,l).classList.add('can');
      if(sel?.type==='unit'||sel?.type==='move')cell(0,sel.lane).classList.add('picked');
      if(sel?.type==='push'){if(sel.from==null){for(let l=0;l<LANES;l++)if(seenFoe[l]&&[-1,1].some(d=>l+d>=0&&l+d<LANES&&!seenFoe[l+d]))cell(1,l).querySelector('.card')?.classList.add('targetable');}else{cell(1,sel.from).classList.add('picked');for(const d of[-1,1]){const l=sel.from+d;if(l>=0&&l<LANES&&!seenFoe[l])cell(1,l).classList.add('can');}}}}
    if(phase==='combat'&&sel?.type==='instant'){const side=SPELLS[sel.name][4]==='ally'?0:1;const flash=SPELLS[sel.name][1]==='flash';for(const u of combat.alive(side)){if(flash&&![-1,1].some(k=>u.lane+k>=0&&u.lane+k<LANES&&!(combat.U[0][u.lane+k]&&combat.U[0][u.lane+k].alive)))continue;els.get(u.id)?.classList.add('targetable');}}}
  function renderHand(){const h=$('.hand');if(!h)return;h.innerHTML=P[0].hand.map(handCard).join('');h.classList.toggle('many',P[0].hand.length>5);}
  function hint(){const el=$('.hint'),t=$('.timer');if(!el)return;t.innerHTML=`<b>라운드 ${round}</b><span>${phase==='prep'?'준비 단계':phase==='combat'?'전투 '+Math.max(0,COMBAT_T-combat.time).toFixed(0)+'초':'종료'}</span>`;
    const note=$('.foe-note');note.textContent=phase==='prep'&&round>1?'상대 보드는 지난 라운드 배치입니다. 이번 라운드에 놓는 카드는 전투 시작 때 공개됩니다.':'';
    if(phase==='prep'){let msg='손패의 챔피언을 누르고 빈 라인을 누르면 배치됩니다. 놓인 챔피언을 누르면 강화·이동할 수 있습니다.';
      if(sel?.type==='hand')msg=cards[sel.name]?`<b>${esc(sel.name)}</b> 선택됨 · 놓을 라인을 누르세요.`:'';if(sel?.type==='move')msg='옮길 빈 라인을 누르세요. (마나 1)';if(sel?.type==='push')msg=sel.from==null?'<b>측면 교란</b> · 밀어낼 상대 챔피언을 누르세요.':'밀어낼 방향의 빈 칸을 누르세요.';
      const inst=P[0].hand.filter(n=>SPELLS[n]?.[0]==='instant');
      el.innerHTML=`<div>${msg}</div><button class="duel-go" data-duel="go">전투 시작</button>${inst.length?`<small>순간 주문(${inst.map(esc).join(', ')})은 전투 중에 씁니다. 쓸 만큼 마나를 남겨 두세요. 남은 마나는 최대 2까지 다음 라운드로 넘어갑니다.</small>`:'<small>남은 마나는 최대 2까지 다음 라운드로 넘어갑니다.</small>'}`;}
    else if(phase==='combat'){el.innerHTML=sel?.type==='instant'?`<div><b>${esc(sel.name)}</b> · 대상을 누르세요. (다시 누르면 취소)</div>`:`<div>자동 전투 중입니다. 정면의 적과 싸우고, 정면이 비면 본체를 공격합니다.</div>`;}}
  function refresh(){setBars();renderHand();renderTraits();markTargets();hint();}
  function closePop(){$('.unit-pop')?.remove();}
  function unitPop(lane){closePop();const u=P[0].board[lane],c=cards[u.name],r=ctx.rectOf(cell(0,lane));
    $('.scene').insertAdjacentHTML('beforeend',`<div class="unit-pop" style="left:${r.x}px;top:${r.y-r.h/2-8}px"><button data-duel="up" ${u.star>=3||c.cost>P[0].mana?'disabled':''}>${u.star>=3?'최대 강화':`강화 ${star(u.star+1)} · 마나 ${c.cost}`}</button><button data-duel="move" ${TUNE.moveCost>P[0].mana||P[0].board.every(Boolean)?'disabled':''}>이동 · 마나 ${TUNE.moveCost}</button></div>`);}
  function beginRound(){round++;phase='prep';sel=null;combat=null;closePop();seenFoe=clone(P[1].board);const mine=clone(P[0].board);P.forEach(p=>startRound(p,round));
    aiPrep(cards,P[1],P[0],mine,rng,round,'smart',.3); // 상대는 내 지난 배치만 보고 동시에 준비한다
    renderBoard();refresh();ctx.banner(`라운드 ${round}`,`마나 ${P[0].mana} · 준비가 끝나면 전투 시작을 누르세요`);sound.play('banner');}
  function go(){if(phase!=='prep')return;endPrep(P[0]);phase='combat';sel=null;closePop();combat=new Combat(cards,[P[0].board,P[1].board],rng,round,[P[0].mods,P[1].mods],true);cursor=0;acc=0;last=performance.now();faceShown=[0,0];
    renderBoard();refresh();for(const u of combat.alive(1))if(!seenFoe[u.lane]||seenFoe[u.lane].name!==u.name||seenFoe[u.lane].star!==u.star)ctx.pulse(els.get(u.id),'vflash',520);
    sound.play('spawn');cancelAnimationFrame(raf);raf=requestAnimationFrame(frame);}
  function frame(now){if(!active||phase!=='combat')return;const dt=Math.min(100,now-last);last=now;acc+=dt*speed*(slow?.2:1);let stepped=false;
    while(acc>=100&&!combat.done){acc-=100;combat.step();stepped=true;playEvents();}
    if(stepped){for(const u of combat.all()){const el=els.get(u.id);if(!el||!u.alive)continue;const hp=Math.max(1,Math.ceil(u.hp)),b=$('.cost b',el);if(b.textContent!==String(hp)){b.textContent=hp;b.parentElement.classList.toggle('cost-multi',hp>=10);}
        el.classList.toggle('frozen',u.stun>0);el.classList.toggle('burning',u.burn>0);el.classList.toggle('shielded',u.shield>0||u.barrier);const s=$('.status',el),a=String(Math.round(u.atk));if(s.textContent!==a)s.textContent=a;}
      setBars();$('.timer span').textContent='전투 '+Math.max(0,COMBAT_T-combat.time).toFixed(0)+'초';}
    if(combat.done){settle();return;}raf=requestAnimationFrame(frame);}
  function playEvents(){const ev=combat.events,batch=ev.slice(cursor);cursor=ev.length;
    batch.forEach((e,i)=>{const el=e.id?els.get(e.id):null,r=el?ctx.rectOf(el):null,u=e.id?combat.find(e.id):null;
      switch(e.t){
        case 'attack':{const dst=e.target?els.get(e.target):hero(1-u.s);if(el&&dst)ctx.basicAttack(el,dst,u.name,()=>{});break;}
        case 'hit':if(el){ctx.pulse(el,e.skill?'vpetrify':'hurt',e.skill?560:320);ctx.floatText('hit',r,e.value);sound.play('hit');if(e.value>=8)ctx.shake(Math.min(1.6,e.value/8));}break;
        case 'face':{const tot=Math.floor(combat.dmg[e.side]);if(tot>faceShown[e.side]){const h=hero(e.side);ctx.floatText('hit',ctx.rectOf(h),tot-faceShown[e.side]);ctx.pulse(h,'vhurt',400);ctx.EG('direct',ctx.rectOf(h));faceShown[e.side]=tot;sound.play('hit');}break;}
        case 'skill':{const tg=new Set();for(const x of batch.slice(i+1)){if(x.t==='skill')break;if((x.src===e.id||x.src===undefined)&&x.id&&x.id!==e.id&&['hit','heal','shield','cc','buff','move','block'].includes(x.t))tg.add(x.id);}ctx.skillFx(u.name,el,[...tg].map(id=>els.get(id)).filter(Boolean));break;}
        case 'heal':if(el){ctx.floatText('heal',r,e.value);ctx.glowCard(el,ctx.PAL.heal,900);if(e.src!==e.id)ctx.EG('heal',r);sound.play('heal');}break;
        case 'shield':if(el){ctx.EG('shield',r);ctx.glowCard(el,ctx.PAL.shield,1000);}break;
        case 'block':if(el){ctx.EG('shield',r);ctx.floatText('heal',r,'막음');}break;
        case 'cc':if(el){ctx.EG(e.kind,r);ctx.glowCard(el,e.kind==='burn'?ctx.PAL.fire:e.kind==='cold'?ctx.PAL.ice:ctx.PAL.volt,900);sound.play('cc');}break;
        case 'buff':if(el){ctx.EG(e.kind,r);ctx.glowCard(el,ctx.PAL.gold,900);}break;
        case 'death':if(el){ctx.EG('death',r);el.classList.add('departing');later(()=>el.remove(),450);}break;
        case 'move':if(el){cell(u.s,e.lane).append(el);ctx.pulse(el,'vflash',420);}break;
        case 'instant':if(el){const k=e.kind;if(k==='ignite')ctx.E('fire1',r,{s:1.6,a:'base'});else if(k==='exhaust')ctx.E('dark',r,{s:1.6});else if(k==='cleanse')ctx.EG('heal',r);else if(k==='smite')ctx.E('thunder',r,{s:1.1,a:'base'});else ctx.E('prism',r,{s:.6});ctx.pulse(el,'vflash',420);sound.play('ability');if(e.side===1)toast(`상대가 ${({ignite:'점화',exhaust:'탈진',cleanse:'정화',smite:'강타',flash:'점멸'})[k]}을(를) 사용했습니다.`);}break;
      }});}
  function settle(){const r=combat.result;P[0].hp-=r.dmg[0];P[1].hp-=r.dmg[1];sel=null;slow=false;
    for(const s of[0,1])for(const u of r.units[s]){const k=stats[s][u.name]=stats[s][u.name]||{dealt:0,face:0};k.dealt+=u.dealt;k.face+=u.face;if(s===1&&u.face>0)stats.lanes[u.lane]+=u.face;}
    stats.rounds.push({round,dealt:r.dmg[1],taken:r.dmg[0]});setBars();
    const over=P[0].hp<=0||P[1].hp<=0;ctx.banner(`라운드 ${round} 결과`,`준 피해 ${r.dmg[1]} · 받은 피해 ${r.dmg[0]}${combat.suddenDmg?` (결전 피해 ${combat.suddenDmg} 포함)`:''}`);
    clearTimeout(nextTimer);nextTimer=later(()=>{if(!active)return;if(over){phase='over';result();}else beginRound();},2300);}
  function result(){const win=P[0].hp>P[1].hp,draw=P[0].hp===P[1].hp,top=Object.entries(stats[0]).sort((a,b)=>(b[1].dealt+b[1].face*8)-(a[1].dealt+a[1].face*8)).slice(0,3),worst=stats.lanes.indexOf(Math.max(...stats.lanes)),leak=Math.max(...stats.lanes);
    renderBoard();hint();$('.scene').insertAdjacentHTML('beforeend',`<div class="pause-shade"><div class="result duel-result"><h2>${draw?'무승부':win?'승리':'패배'}</h2><p>${round}라운드 · 내 체력 ${Math.max(0,Math.round(P[0].hp))} · 상대 체력 ${Math.max(0,Math.round(P[1].hp))}</p>
      <table><tr><th>활약한 카드</th><th>챔피언에게 준 피해</th><th>본체에 준 피해</th></tr>${top.map(([n,v])=>`<tr><td>${esc(n)}</td><td>${Math.round(v.dealt)}</td><td>${v.face.toFixed(1)}</td></tr>`).join('')}</table>
      <p class="report">${leak>0?`가장 많이 뚫린 곳은 <b>${worst+1}번 라인</b>입니다 (본체 피해 ${leak.toFixed(1)}).`:'본체가 직접 맞은 라인이 없습니다.'}</p>
      <p class="report">라운드별 준/받은 피해: ${stats.rounds.map(x=>`${x.round}R ${x.dealt}/${x.taken}`).join(' · ')}</p>
      <button class="whitebtn" data-duel="again">다시 하기</button><button class="linebtn" data-duel="quit">로비로</button></div></div>`);sound.play(win?'win':'lose');}
  function chooseDeck(){ctx.shell(true);$('.scene').classList.add('duel');$('.scene').innerHTML=`<div class="deck-choice"><h2>새 규칙 시험판</h2><p>라운드마다 챔피언을 라인에 놓고 자동 전투를 지켜봅니다. 사용할 덱을 고르세요. 상대는 다른 덱을 씁니다.</p><div class="deck-options">${Object.entries(DECKS).map(([name,d])=>`<button data-duel-deck="${esc(name)}"><h3>${esc(name)} 덱</h3><p>${esc(d.desc)}</p><div class="mini">${d.list.map(n=>`<span class="${SPELLS[n]?'sp':''}" data-tip="${esc(n)}">${esc(n)}</span>`).join('')}</div></button>`).join('')}</div><button class="linebtn" data-duel="quit">로비로</button></div><div class="practice">새 규칙 시험판</div>`;}
  function begin(name){const other=Object.keys(DECKS).find(n=>n!==name);myDeck={name,...DECKS[name]};foeDeck={name:other,...DECKS[other]};rng=mulberry(crypto.getRandomValues(new Uint32Array(1))[0]);P=[new Player(myDeck.list,rng),new Player(foeDeck.list,rng)];round=0;stats={0:{},1:{},lanes:Array(LANES).fill(0),rounds:[]};shell();ctx.fxStart();beginRound();}
  const HELP='<b>규칙 요약</b><p>1. 준비 단계에 챔피언을 5개 라인 중 빈 곳에 놓습니다. 놓은 자리는 고정이고, 옮기려면 마나 1이 듭니다.</p><p>2. 전투는 자동입니다. 정면의 적과 싸우고, 정면이 비면 상대 본체를 때립니다.</p><p>3. 마나는 라운드마다 1씩 늘어 최대 10입니다. 배치, 강화(★), 주문에 씁니다.</p><p>4. 지원 챔피언은 양옆 아군을 돕습니다. 같은 특성끼리 붙이면 강해지고, 2명·4명이면 특성 효과가 켜집니다.</p><p>5. 순간 주문은 전투 중에 직접 눌러 씁니다. 전투당 한 번입니다.</p><p>6. 본체 체력이 0이 되면 집니다. 9라운드부터는 양쪽 모두 추가 피해를 받습니다.</p>';
  function onClick(e){if(!active)return;const t=e.target;
    const d=t.closest('[data-duel]')?.dataset.duel,deck=t.closest('[data-duel-deck]')?.dataset.duelDeck;
    if(deck){sound.play('click');begin(deck);return;}
    if(d==='quit'){stop();ctx.exit();return;}if(d==='again'){chooseDeck();phase='idle';return;}
    if(d==='sound'){sound.muted=!sound.muted;t.closest('button').textContent=sound.muted?'소리 켜기':'소리 끄기';return;}
    if(d==='speed'){speed=speed===1?2:speed===2?.5:1;t.closest('button').textContent=`전투 ${speed}배`;return;}
    if(d==='help'){$('.info-panel')?.remove();$('.scene').insertAdjacentHTML('beforeend',`<aside class="info-panel duel-help" role="dialog">${HELP}<button class="whitebtn" data-duel="help-close">닫기</button></aside>`);return;}
    if(d==='help-close'){$('.info-panel')?.remove();return;}
    if(d==='go'){go();return;}
    if(d==='up'&&sel?.type==='unit'){if(upgrade(P[0],cards,sel.lane)){sound.play('spawn');const l=sel.lane;sel=null;closePop();renderBoard();refresh();ctx.pulse(cell(0,l).querySelector('.card'),'vflash',480);ctx.EG('boost',ctx.rectOf(cell(0,l)));}return;}
    if(d==='move'&&sel?.type==='unit'){sel={type:'move',lane:sel.lane};closePop();refresh();return;}
    const hand=t.closest('[data-duel-hand]')?.dataset.duelHand,unit=t.closest('[data-duel-unit]')?.dataset.duelUnit,c=t.closest('.cell[data-owner]');
    if(phase==='prep'){
      if(hand){closePop();const sp=SPELLS[hand],cost=costOf(P[0],cards,hand);sound.play('click');
        if(sp&&sp[0]==='instant'){toast(`${hand}은(는) 전투 중에 쓰는 순간 주문입니다. 마나 ${sp[2]}을 남겨 두세요.`);return;}
        if(cost>P[0].mana){toast('마나가 부족합니다.');return;}
        if(sp){if(sp[1]==='push'){if(P[0].mods.push){toast('측면 교란은 한 라운드에 한 번만 쓸 수 있습니다.');return;}sel=sel?.type==='push'?null:{type:'push',name:hand,from:null};refresh();return;}
          cast(P[0],P[1],hand);sel=null;toast(`${hand} 사용 · ${sp[3]}`);ctx.E('spark',ctx.rectOf($('[data-resource="0"] .mana .resource-emblem')),{s:.4});refresh();return;}
        sel=sel?.type==='hand'&&sel.name===hand?null:{type:'hand',name:hand};refresh();return;}
      if(c){const owner=Number(c.dataset.owner),lane=Number(c.dataset.lane);
        if(sel?.type==='push'&&owner===1){if(sel.from==null){if(seenFoe[lane]&&[-1,1].some(k=>lane+k>=0&&lane+k<LANES&&!seenFoe[lane+k])){sel.from=lane;refresh();}else toast('옆에 빈 라인이 있는 상대 챔피언을 고르세요.');}
          else if(!seenFoe[lane]&&Math.abs(lane-sel.from)===1){cast(P[0],P[1],sel.name,{lane:sel.from,dir:lane-sel.from});toast('측면 교란 예약 · 전투 시작 때 상대를 밀어냅니다.');sel=null;refresh();}else{sel.from=null;refresh();}return;}
        if(owner!==0)return;
        if(P[0].board[lane]){if(sel?.type==='hand'){toast('빈 라인에 놓으세요.');return;}if(sel?.type==='unit'&&sel.lane===lane){sel=null;closePop();refresh();return;}sel={type:'unit',lane};unitPop(lane);refresh();sound.play('click');return;}
        if(sel?.type==='hand'&&cards[sel.name]){if(place(P[0],cards,sel.name,lane)){sel=null;sound.play('spawn');renderBoard();refresh();ctx.pulse(cell(0,lane).querySelector('.card'),'vflash',480);}return;}
        if(sel?.type==='move'){if(move(P[0],sel.lane,lane)){sel=null;sound.play('click');renderBoard();refresh();}return;}
      }
      if(!t.closest('.unit-pop')&&sel?.type==='unit'){sel=null;closePop();refresh();}
      return;}
    if(phase==='combat'){
      if(hand){const sp=SPELLS[hand];if(!sp||sp[0]!=='instant')return;if(combat.used[0]){toast('순간 주문은 한 전투에 한 번만 쓸 수 있습니다.');return;}if(sp[2]>P[0].mana){toast('남겨 둔 마나가 부족합니다.');return;}
        sel=sel?.type==='instant'&&sel.name===hand?null:{type:'instant',name:hand};slow=!!sel;refresh();return;}
      if(unit&&sel?.type==='instant'){const sp=SPELLS[sel.name],side=sp[4]==='ally'?0:1,u=combat.find(unit);if(!u||u.s!==side||!u.alive){toast(side?'적 챔피언을 고르세요.':'아군 챔피언을 고르세요.');return;}
        if(combat.instant(0,sp[1],unit)){P[0].mana-=sp[2];P[0].hand.splice(P[0].hand.indexOf(sel.name),1);playEvents();}else toast(sp[1]==='flash'?'옆에 빈 라인이 있는 아군만 옮길 수 있습니다.':'지금은 쓸 수 없습니다.');sel=null;slow=false;refresh();}
    }}
  function onOver(e){if(!active)return;const c=e.target.closest('.card,[data-tip]');if(!c||c.contains(e.relatedTarget))return;const name=c.dataset.card||c.dataset.tip;if(!name||(!cards?.[name]&&!SPELLS[name]))return;let st=1;const id=c.dataset.duelUnit;if(id&&phase==='combat')st=combat.find(id)?.star||1;else if(id){const[o,l]=id.split(':').map(Number);st=(o?seenFoe:P[0].board)[l]?.star||1;}
    $('.battle-tooltip')?.remove();$('.scene').insertAdjacentHTML('beforeend',`<div class="battle-tooltip duel-tip">${describe(name,st)}</div>`);}
  function onOut(e){if(!active)return;const c=e.target.closest('.card,[data-tip]');if(c&&!c.contains(e.relatedTarget))$('.battle-tooltip')?.remove();}
  function stop(){active=false;cancelAnimationFrame(raf);clearTimeout(nextTimer);ctx.fxStop();phase='idle';}
  root.addEventListener('click',onClick);root.addEventListener('pointerover',onOver);root.addEventListener('pointerout',onOut);
  return{start(){cards=buildCards(ctx.data);active=true;phase='idle';chooseDeck();},stop,get active(){return active;},
    debug:()=>({P,round,phase,combat,cards,go,begin})};
}
