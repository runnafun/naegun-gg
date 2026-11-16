import { Game, validateDeck } from './engine.mjs?v=4';
import { Sound } from './audio.mjs';
import { Efk } from './efk.mjs?v=10';
import { createDuel } from './duel.mjs?v=11';
const $=(s,e=document)=>e.querySelector(s),$$=(s,e=document)=>[...e.querySelectorAll(s)];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const root=$('#game-root'),sound=new Sound(),asset=n=>`/lotocard/assets/${n}.webp`,clock=t=>`${Math.floor(t/60).toString().padStart(2,'0')}:${Math.floor(t%60).toString().padStart(2,'0')}`;
let data,cards,profile,save,view='lobby',deckIndex=0,filter='all',chosenSlot=-1,pop=null,game=null,stage=null,paused=false,selected=null,flashTarget=null,drag=null,raf=0,last=0,accum=0,scale=1,toastTimer,bannerTimer,events=[],logs=[],battleStarted=false;
let battleSpeed=2,lastSync=0,logTimer=0;
function fadeLogLater(){clearTimeout(logTimer);$('.battle-log')?.classList.remove('faded');logTimer=setTimeout(()=>$('.battle-log')?.classList.add('faded'),4000);}
const units=new Map(),timeouts=new Set();
const later=(fn,ms)=>{const id=setTimeout(()=>{timeouts.delete(id);fn();},ms);timeouts.add(id);return id;};
const descriptions={selfheal:'자신의 체력을 회복합니다.',selfshield:'자신에게 보호막을 부여합니다.',stun:'적 선두를 기절시킵니다.',cold:'적 선두에 냉기를 부여합니다. 냉기 중첩 시 빙결됩니다.',snipe:'체력이 가장 낮은 적을 공격합니다.',aoe:'적 중앙 최대 3명을 공격합니다.',drain:'적 선두를 공격하고 자신의 체력을 회복합니다.',heal:'잃은 체력이 가장 많은 아군을 회복합니다.',strike:'적 선두에게 스킬 피해를 입힙니다.',pull:'적 후열을 맨 앞으로 끌어옵니다.',ward:'자신 바로 다음 아군에게 CC 면역을 부여합니다.',hook:'뒤에서 두 번째 적을 맨 앞으로 끌어옵니다.',shieldnext:'자신 바로 다음 아군에게 보호막을 부여합니다.',shieldfront:'아군 선두에게 보호막을 부여합니다.',boost:'자신 바로 다음 아군의 다음 공격을 강화합니다.',stunaoe:'적 선두 2명을 기절시킵니다.',rotate:'적 선두를 공격하고 두 번째 자리로 밀어냅니다.',backstab:'적 마지막 카드를 공격합니다.',stunpunish:'기절 상태의 적 선두에게 추가 피해를 입힙니다.',swap:'적 선두 2명을 공격하고 순서를 바꿉니다.',rescue:'아군 선두를 보호하고 후열로 이동시킵니다.',guardfront:'아군 선두의 받는 피해를 줄입니다.',tankbuster:'기본 체력 30 이상인 적에게 추가 피해를 입힙니다.',rally:'아군 선두 2명의 다음 공격을 강화합니다.',shatter:'적 선두 3명의 보호막을 깎고 피해를 입힙니다.',teamshield:'자신 다음 아군 2명에게 보호막을 부여합니다.',coldaoe:'적 선두 2명에게 냉기를 부여합니다.',coldpunish:'냉기·기절 상태의 적에게 추가 피해를 입힙니다.',consume:'적 선두를 공격하고 냉기를 부여하며 자신을 회복합니다.',frostdrain:'냉기 상태의 적에게 추가 피해를 입히고 자신을 회복합니다.',burn:'적 선두에게 2초마다 지속 피해를 입힙니다.',teamguard:'아군 선두 3명의 받는 피해를 줄입니다.',thorns:'공격한 적에게 피해를 반사합니다.',haste:'자신 다음 아군 2명의 공격 대기 시간을 줄입니다.'};
function persist(){try{localStorage.setItem(`lotocard-practice-v1:${profile.id}`,JSON.stringify(save));}catch{toast('브라우저 저장 공간을 사용할 수 없습니다. 이번 세션에서만 유지됩니다.');}}
function loadSave(){const defaults={decks:[data.decks['기본'],data.decks['빙결'],data.decks['속공']].map(x=>[...x]),level:1,unlocked:1,wins:[],muted:false};try{const v=JSON.parse(localStorage.getItem(`lotocard-practice-v1:${profile.id}`)||'null');if(v&&Array.isArray(v.decks)&&v.decks.length===3&&v.decks.every(d=>!validateDeck(d,cards))){defaults.decks=v.decks;defaults.level=Math.max(1,Math.min(8,Number(v.level)||1))|0;defaults.unlocked=Math.max(1,Math.min(10,Number(v.unlocked)||1))|0;defaults.wins=Array.isArray(v.wins)?v.wins.filter(n=>Number.isInteger(n)&&n>=1&&n<=10):[];defaults.muted=!!v.muted;}}catch{}return defaults;}
function card(name,{unit=null,hand=false,small=false,level=save?.level||1,lazy=true}={}){
  const c=cards[name],frame=c.kind==='skill'?'skill':c.kind==='spell'?'spell':c.rarity==='전설'?'dia':c.rarity==='영웅'?'gold':'silver';
  return `<button class="card ${c.kind!=='champion'?'tactic':''} ${unit?'unit':''}" data-card="${esc(name)}" ${unit?`data-unit="${unit.id}"`:''} aria-label="${esc(name)} · 마나 ${c.cost}${unit?' · 체력 '+unit.hp:''}" ${hand?'data-hand="true"':''}>${c.art?`<img class="art" src="${esc(c.art)}" alt="" loading="${lazy?'lazy':'eager'}" decoding="async" draggable="false">`:`<span class="art pending-art"><small>전용 이미지<br>준비 중</small></span>`}<img class="frame" src="${asset('cardoutline_'+frame)}" alt="" draggable="false"><span class="cost ${unit?'hp':''} ${(unit?Math.max(0,unit.hp):c.cost)>=10?'cost-multi':''}"><b>${unit?Math.max(0,unit.hp):c.cost}</b></span><span class="caption"><em>${esc(name)}</em><small>${c.kind==='champion'?`레벨 ${level}`:c.kind==='skill'?'스킬':'스펠'}</small></span>${!unit&&!hand?'<span class="card-info">i</span>':''}${unit?'<span class="status"></span><span class="cooldown"><i></i></span>':''}</button>`;
}
function avatar(){return profile.avatar||`https://ddragon.leagueoflegends.com/cdn/${data.cdnVersion}/img/profileicon/29.png`;}
function resize(){const height=view==='battle'||view==='duel'?834:750;scale=Math.min(innerWidth/1280,innerHeight/height);const scene=$('.scene');if(scene){scene.style.setProperty('--scale',scale);scene.style.height=height+'px';}efk?.resize(scale);}
function shell(battle=false){root.innerHTML=`<div class="backdrop ${battle?'battle':''}"></div><main class="scene ${battle?'battle-scene':'lobby-scene'}" aria-label="롤토카드 ${battle?'전투':'로비'}"></main>`;resize();}
function menu(name,sub,n,action){return `<button class="menu" data-action="${action}" style="background-image:url('${asset('menu_backgrond'+n)}')"><b>${name}</b><small>${sub}</small></button>`;}
function lobby(){
  efk?.destroy();efk=null;gone.clear();game=null;units.clear();battleStarted=false;view='lobby';selected=null;flashTarget=null;paused=false;events=[];shell();
  $('.scene').innerHTML=`<div class="sitebar"><a href="/" target="_top"><strong>내전.GG</strong></a><nav class="lobby-site-nav"><a href="/" target="_top">홈</a><a href="/matches" target="_top">내전정보</a><a href="/profile-search" target="_top">프로필검색</a><a href="/ranking" target="_top">내전랭킹</a><a href="/shop" target="_top">상점</a><span>롤토카드 · 관리자 테스트</span></nav></div><div class="lobby-profile"><img src="${esc(avatar())}" alt=""><div><b>${esc(profile.name)}</b><small>LV. ${save.level}</small></div></div><div class="wallets"><div class="wallet"><img src="${asset('ggcoin_icon')}" alt="GG">테스트</div><div class="wallet"><img src="${asset('coin_icon')}" alt="코인">무제한</div><button class="round" data-action="record" aria-label="플레이 기록">♜</button><button class="round" data-action="sound" aria-label="소리 전환">${sound.muted?'🔇':'♫'}</button></div><nav class="menus">${menu('덱 편집하기','카드 덱을 편집하고 전투를 준비하세요',1,'deck')}${menu('모험하기','다양한 결투가와 배틀하세요',2,'stages')}${menu('요일결투','요일마다 열리는 특색 있는 전장을 경험하세요',3,'soon')}${menu('소환하기','챔피언 카드와 룬을 소환하세요',4,'soon')}${menu('도감보기','수집한 챔피언·스킬·스펠을 확인하세요',5,'codex')}</nav><div class="reserved" aria-hidden="true"></div><nav class="rightmenus">${menu('친선전','친구와 함께 편하게 경쟁하세요',6,'soon')}${menu('경쟁전','경쟁을 통해 자신의 위치를 증명하세요',7,'soon')}</nav><div class="activity"><b>관리자 테스트</b>에 오신 것을 환영합니다.<br>챔피언 40종 · 스킬 12종 · 스펠 5종 지급<br>덱을 편집하고 데마시아로 떠나보세요.</div><div class="practice">연습 모드 · 전투와 덱은 이 브라우저에서 처리됩니다 · 실제 재화·보상 변동 없음</div>`;
  root.append($('.sitebar'));
}
function closePanel(){view='lobby';$('.overlay')?.remove();pop=null;chosenSlot=-1;}
function panel(markup,cls=''){ $('.overlay')?.remove();$('.scene').insertAdjacentHTML('beforeend',`<div class="overlay"><section class="panel ${cls}" role="dialog" aria-modal="true">${markup}</section></div>`);}
function renderDeck(){view='deck';const deck=save.decks[deckIndex];panel(`<header class="panel-head"><span>덱 편집하기</span><button class="textbtn" data-action="close">나가기<img class="exit-arrow" src="${asset('arrow')}" alt=""></button></header><div class="deck-left"><div class="deck-heading"><span>전투덱</span><span class="slots">${[0,1,2].map(i=>`<button class="${i===deckIndex?'on':''}" data-deck="${i}">${i+1}</button>`).join('')}</span></div><div class="deck-grid">${deck.map((name,i)=>`<div class="deck-slot ${chosenSlot===i?'picked':''}" data-slot="${i}">${card(name)}</div>`).join('')}</div><div class="deck-footer">챔피언 7 · 스킬 4 · 스펠 1 / 12<br>${chosenSlot<0?'교체할 덱 카드를 먼저 선택하세요.':'오른쪽에서 같은 종류의 카드를 골라 장착하세요.'}</div></div><div class="deck-right"><div class="tabs">${[['all','전체'],['champion','챔피언'],['skill','스킬'],['spell','스펠']].map(([id,label])=>`<button class="${filter===id?'on':''}" data-filter="${id}">${label}</button>`).join('')}</div><div class="collection">${Object.values(cards).filter(c=>filter==='all'||c.kind===filter).map(c=>`<div class="collection-item">${card(c.name)}<div class="ownedbar" title="관리자 테스트용 카드 진행도 예시"><i></i><span>2/8</span></div></div>`).join('')}</div></div><div class="test-controls"><label>연습 카드 레벨 <select id="test-level">${[1,2,3,4,5,6,7,8].map(i=>`<option ${save.level===i?'selected':''}>${i}</option>`).join('')}</select></label></div>`,'deck-panel');}
function clearCardPop(){$('.card-pop')?.remove();$$('.collection .card.picked').forEach(el=>el.classList.remove('picked'));pop=null;}
// zoom 과 무관하게 CSS px 로 환산 (getBoundingClientRect 는 확대된 값, computed width 는 원래 값)
function placeCardPop(){
  const panel=$('.deck-panel'),list=$('.collection'),box=$('.card-pop'),anchor=$('.collection .card.picked');
  if(!panel||!list||!box||!anchor)return false;
  const panelRect=panel.getBoundingClientRect(),z=panelRect.width/(Number.parseFloat(getComputedStyle(panel).width)||848)||1;
  const cardRect=anchor.getBoundingClientRect(),listRect=list.getBoundingClientRect();
  if(cardRect.bottom<listRect.top+8*z||cardRect.bottom>listRect.bottom+2*z)return false;
  box.style.left=(cardRect.left-panelRect.left)/z-1+'px';box.style.top=(cardRect.bottom-panelRect.top)/z-3+'px';box.style.width=cardRect.width/z+2+'px';
  return true;
}
// 시안 5번: 선택한 카드 하단에 3px 겹쳐 붙는 [레벨 업 하기 / 장착하기]. 스크롤 영역 밖(panel)에 넣어 잘리지 않게 한다.
function showCardPop(name,node){
  clearCardPop();
  const panel=$('.deck-panel'),list=$('.collection'),anchor=node&&$('.card',node);
  if(!panel||!list||!anchor)return;
  const upgrade=cards[name].kind==='champion',popHeight=upgrade?49.1:25.8;
  const z=panel.getBoundingClientRect().width/(Number.parseFloat(getComputedStyle(panel).width)||848)||1;
  const listRect=list.getBoundingClientRect(),cardRect=anchor.getBoundingClientRect();
  const below=(cardRect.bottom-listRect.bottom)/z-3+popHeight+6,above=(cardRect.top-listRect.top)/z-12;
  if(below>0||above<0)list.scrollTop+=below>0?below:above;
  pop=name;anchor.classList.add('picked');
  panel.insertAdjacentHTML('beforeend',`<div class="card-pop" role="group" aria-label="${esc(name)} 카드 작업">${upgrade?`<button class="upgrade-action" data-upgrade="${esc(name)}" ${save.level>=8?'disabled':''}><strong>${save.level>=8?'최대 레벨':'레벨 업 하기'}</strong>${save.level>=8?'':`<span class="upgrade-price">450 <img src="${asset('coin_icon')}" alt="코인"></span>`}</button>`:''}<button class="equip-action" data-equip="${esc(name)}">장착하기</button></div>`);
  placeCardPop();
}
function practiceUpgrade(name){
  if(cards[name]?.kind!=='champion')return;
  if(save.level>=8){toast('연습 레벨 최대치입니다.');return;}
  // Currency and individual-card progression are not yet implemented in this practice build.
  // Preserve the reference art's 450-coin button without touching GG coins or the database.
  const list=$('.collection'),scroll=list?.scrollTop||0;
  save.level++;persist();renderDeck();
  $('.collection').scrollTop=scroll;
  const match=$$('.collection-item').find(el=>$('.card',el)?.dataset.card===name);
  if(match)showCardPop(name,match);
  toast(`연습 카드 레벨 ${save.level} · 재화 소모 없음`);
}
function info(name){const c={...cards[name],...(data.levels.find(c=>c.name===name&&c.level===save.level)||{})};$('.info-panel')?.remove();$('.scene').insertAdjacentHTML('beforeend',`<section class="info-panel" role="dialog" aria-label="카드 정보"><h3>${esc(name)}</h3><p>${esc(c.description||descriptions[c.effect])}</p><p>마나 ${c.cost} · ${c.kind==='champion'?`체력 ${c.hp} · 공격 ${c.atk}<br>공격 간격 ${c.interval}초 · `:''}스킬 주기 ${c.cd}초${c.kind==='champion'?`<br>효과 수치 ${c.value} · ${esc(c.rarity)} · ${esc(c.role)}`:''}</p><button class="whitebtn" data-action="info-close">닫기</button></section>`);}
function equip(name){if(chosenSlot<0){toast('왼쪽에서 교체할 덱 카드를 먼저 선택하세요.');return;}const next=[...save.decks[deckIndex]];next[chosenSlot]=name;const error=validateDeck(next,cards);if(error){toast(error);return;}save.decks[deckIndex]=next;persist();sound.play('spawn');const equippedSlot=chosenSlot;chosenSlot=-1;renderDeck();$$('.deck-slot .card')[equippedSlot]?.classList.add('spawned');toast(`${name} 장착 완료`);}
function renderStages(){view='stages';panel(`<header class="panel-head"><span>모험하기</span><div class="stage-title"><button class="textbtn" disabled aria-label="이전 스테이지"><img style="transform:rotate(180deg)" src="${asset('arrow')}" alt=""></button><b><strong>스테이지 1</strong>&nbsp; | &nbsp;데마시아</b><button class="textbtn" data-action="stage-soon" aria-label="다음 스테이지"><img src="${asset('arrow')}" alt=""></button></div><button class="textbtn" data-action="close">나가기</button></header><div class="stage-grid">${data.stages.filter(s=>s.world===1).map(s=>`<div class="stage-tile ${s.index>save.unlocked?'locked':''}"><strong>1-${s.index} ${save.wins.includes(s.index)?'✓':''}</strong><b>${s.boss?'가렌 · 보스':esc(s.deck[0])}</b><small>${esc(s.lesson)} · 상대 Lv.${s.enemy_level}</small><button class="whitebtn" data-stage="${s.index}" ${s.index>save.unlocked?'disabled':''}>${s.index>save.unlocked?'잠김':'플레이'}</button><button class="linebtn" data-preview="${s.index}">덱확인</button></div>`).join('')}</div><div class="test-controls"><span>사용 전투덱</span>${[0,1,2].map(i=>`<button class="${deckIndex===i?'whitebtn':'linebtn'}" data-stage-deck="${i}">${i+1}</button>`).join('')}<span>챔피언 Lv.${save.level} · 승리하면 다음 전투 해금</span></div>`,'stages');}
function preview(index){const s=data.stages.find(s=>s.world===1&&s.index===index);$('.deck-preview')?.remove();$('.panel').insertAdjacentHTML('beforeend',`<div class="deck-preview" role="dialog" aria-label="상대 덱"><div style="display:flex;justify-content:space-between"><b>스테이지 1-${index} | ${esc(s.archetype)}</b><button class="textbtn" data-action="preview-close">나가기</button></div><div class="preview-grid">${s.deck.map(n=>card(n,{level:s.enemy_level})).join('')}</div></div>`);}
function codex(){view='codex';panel(`<header class="panel-head"><span>도감 · 전체 57종</span><button class="textbtn" data-action="close">나가기</button></header><div class="codex-grid">${Object.keys(cards).map(n=>card(n)).join('')}</div>`);}
function toast(message){$('.toast')?.remove();clearTimeout(toastTimer);$('.scene').insertAdjacentHTML('beforeend',`<div class="toast" role="status">${esc(message)}</div>`);toastTimer=setTimeout(()=>$('.toast')?.remove(),3500);}
function resource(p){return `<div class="resource" data-resource="${p}"><div class="bar mana"><span class="track"><i class="fill"></i><i class="ghost"></i><i class="edge"></i><i class="need"></i></span><span class="resource-emblem"><img src="${asset('mana')}" alt=""><b aria-label="마나">5</b></span></div><div class="bar health"><span class="track"><i class="lag"></i><i class="fill"></i></span><span class="resource-emblem"><img src="${asset('hp')}" alt=""><b aria-label="체력">30</b></span></div></div>`;}
function portrait(p){return `<div class="portrait ${p?'enemy':''}" data-portrait="${p}"><img class="avatar" src="${p?cards[stage.deck[0]].art:esc(avatar())}" alt=""><img class="ring" src="${asset('userui_2')}" alt=""><strong>${p?`${stage.deck[0]} · 1-${stage.index}`:esc(profile.name)}</strong></div>`;}
function boardRow(p){const cells=[['side',0],...Array.from({length:5},(_,i)=>['main',i]),['object',0]];return `<div class="row" data-row="${p}">${cells.map(([zone,i])=>`<div class="cell" data-owner="${p}" data-zone="${zone}" data-pos="${i}"><small>${zone==='side'?'사이드':zone==='object'?'오브젝트':i===0?'선두':''}</small></div>`).join('')}</div>`;}
let starting=false,duel=null;const NEW_RULES=true;
// 3D 이펙트 층 시작/정리 (기존 전투와 새 규칙 시험판이 함께 쓴다)
function fxStart(){efk?.destroy();const layer=efk=new Efk($('.scene')),say=t=>{const el=$('.fxstatus');if(el)el.textContent=t;};say('3D 이펙트: 시작 중…');
  layer.init(scale).then(()=>{if(efk!==layer)return;const all=Object.values(N);layer.preload(all);let n=0;const tick=()=>{if(efk!==layer)return;const v=[...layer.effects.values()],ok=v.filter(e=>e.ready).length,bad=[...layer.effects].filter(([,e])=>e.failed).map(([k])=>k.split('/').pop());
      say(!layer.ok?'3D 이펙트: 실행 중 꺼짐':`3D 이펙트: ${ok}/${all.length} 준비`+(bad.length?` · 실패 ${bad.length}개: ${bad.slice(0,4).join(', ')}`:''));if(layer.ok&&ok+bad.length<all.length&&n++<60)later(tick,500);};tick();})
    .catch(err=>{say('3D 이펙트 시작 실패: '+(err?.message||err));if(efk===layer){layer.destroy();efk=null;}});}
function fxStop(){efk?.destroy();efk=null;}
// 새 규칙용 스킬 연출: 시전 카드 발광 + 챔피언별 3D 이펙트를 대상 위치에 재생
function skillFx(name,cEl,targetEls){const spec=FX[name]||{fx:[]},th=themeOf(name),from=rectOf(cEl);glowCard(cEl,th.pal,1000);pulse(cEl,'casting',450);sound.play('ability');
  const rects=targetEls.filter(el=>el&&el!==cEl&&el.isConnected).map(rectOf),center=rects.length?{x:rects.reduce((s,r)=>s+r.x,0)/rects.length,y:rects.reduce((s,r)=>s+r.y,0)/rects.length,w:68,h:105}:from;
  if(spec.lunge&&rects[0])lunge(cEl,rects[0],.5,60);const wait=spec.travel&&rects.length?200:60;if(spec.travel&&rects.length)(spec.mid?[center]:rects).forEach(r=>fly(from,r,th,{dur:wait,arc:spec.travel==='bomb'?30:0}));
  later(()=>{for(const[key,where,o]of spec.fx){if(where==='self')E(key,from,o);else if(where==='mid'){if(rects.length)E(key,center,o);}else rects.forEach(r=>E(key,r,o));}if(spec.shake&&rects.length)shake(spec.shake);},wait);}
const duelCtx=()=>({$,$$,esc,asset,root,sound,later,toast,data,profile,avatar,shell,rectOf,floatText,pulse,glowCard,shake,basicAttack,skillFx,E,EG,PAL,fxStart,fxStop,banner:showBanner,
  art:name=>cards[name]?.art||'',frame:name=>{const c=cards[name];return c.kind==='skill'?'skill':c.kind==='spell'?'spell':c.rarity==='전설'?'dia':c.rarity==='영웅'?'gold':'silver';},exit:()=>lobby()});
async function start(index){
  if(starting)return;starting=true;
  toast('전투 이미지를 준비하는 중…');
  await Promise.all(['ingamebackgrund','ingamemat','userui_1','userui_2','timeui_3','object_titke_backgrund','hp','mana'].map(n=>new Promise(resolve=>{const im=new Image();im.onload=resolve;im.onerror=resolve;im.src=asset(n);setTimeout(resolve,7000);})));
  starting=false;
  if(NEW_RULES){timeouts.forEach(clearTimeout);timeouts.clear();view='duel';duel=duel||createDuel(duelCtx());duel.start();return;}
const s=data.stages.find(s=>s.world===1&&s.index===index);if(!s||index>save.unlocked)return;const error=validateDeck(save.decks[deckIndex],cards);if(error){toast(error);return;}
  stage=s;events=[];units.clear();logs=[];selected=null;flashTarget=null;paused=false;view='battle';accum=0;last=performance.now();battleStarted=true;
  game=new Game(data,[save.decks[deckIndex],s.deck],{cardLevel:save.level,enemyLevel:s.enemy_level,aiLevel:s.level,seed:crypto.getRandomValues(new Uint32Array(1))[0],onEvent:e=>events.push(e)});shell(true);
  $('.scene').innerHTML=`<div class="battle-border"></div><div class="battle-controls"><button data-action="pause">일시정지</button><button data-action="quit">나가기</button><button data-action="sound">${sound.muted?'소리 켜기':'소리 끄기'}</button><button data-action="help">도움말</button><button data-action="speed">전투 ${battleSpeed}배</button></div><div class="object-timers">${[['dragon',540],['red',360],['blue',360],['crab',180]].map(([kind,t])=>`<div class="object-timer" data-obj-timer="${kind}" data-at="${t}"><img src="${asset(kind==='crab'?'rockcrab_icon':kind==='blue'?'biue_icon':kind+'_icon')}" alt="${kind}"><span>${clock(t)}</span></div>`).join('')}</div><div class="timer" role="timer">00:00</div><div class="battle-log"><div class="battle-log-event"><span class="battle-log-message"><b>전투 시작</b> · ${esc(s.lesson)}</span></div></div><div class="board"><div class="plane"><div class="mat"></div><div class="rows">${boardRow(1)}${boardRow(0)}</div>${[['own','대기열'],['enemy','상대 덱']].map(([side,label])=>`<div class="deckstack ${side}" role="img" aria-label="${label}" title="${label}"><img class="art" src="${esc(cards['알리스타'].art)}" alt="" draggable="false"><img class="frame" src="${asset('cardoutline_silver')}" alt="" draggable="false"></div>`).join('')}</div></div><div class="hudstrip">${resource(0)}</div>${portrait(0)}<div class="opponent-strip">${resource(1)}</div>${portrait(1)}<div class="hand"></div><div class="chatbox"><div><b>안내</b> 카드를 끌어놓거나 선택 후 빈칸을 누르세요.</div><input maxlength="100" aria-label="연습 메모 입력" placeholder="연습 메모 입력 · 다른 사용자에게 전송되지 않습니다"></div><div class="hint"></div><div class="fxlayer"></div><div class="practice">관리자 연습 · 메인 5칸 + 사이드 1칸 · 상대 오브젝트 칸은 배치 불가 · <span class="fxstatus"></span> <span class="fxerror"></span></div>`;
  gone.clear();manaSeen[0]=manaSeen[1]=null;
  // 3D 이펙트 층(Effekseer). 전투 시작 때 이펙트 파일을 모두 미리 불러온다. WebGL 을 못 쓰는 환경에서는 입자 이펙트 없이 진행된다.
  efk?.destroy();{const layer=efk=new Efk($('.scene')),say=t=>{const el=$('.fxstatus');if(el)el.textContent=t;};say('3D 이펙트: 시작 중…');
    layer.init(scale).then(()=>{if(efk!==layer)return;const all=Object.values(N);layer.preload(all);let n=0;const tick=()=>{if(efk!==layer)return;const v=[...layer.effects.values()],ok=v.filter(e=>e.ready).length,bad=[...layer.effects].filter(([,e])=>e.failed).map(([k])=>k.split('/').pop());
        say(!layer.ok?'3D 이펙트: 실행 중 꺼짐 (그래픽 컨텍스트 손실)':`3D 이펙트: ${ok}/${all.length} 준비`+(bad.length?` · 실패 ${bad.length}개: ${bad.slice(0,4).join(', ')}`:''));if(layer.ok&&ok+bad.length<all.length&&n++<60)later(tick,500);};tick();})
      .catch(err=>{say('3D 이펙트 시작 실패: '+(err?.message||err));if(efk===layer){layer.destroy();efk=null;}});}
  sync();fadeLogLater();showBanner('전투를 시작합니다',`스테이지 1-${index} · ${s.lesson}`);sound.play('banner');
}
function sync(){if(!game||view!=='battle')return;
  $('.timer').textContent=clock(game.t);
  for(const p of [0,1]){const r=$(`[data-resource="${p}"]`);renderMana(p,game.mana[p]);const hp=Math.max(0,game.hp[p]),b=$('.health',r);b.style.setProperty('--amount',Math.min(100,hp/30*100)+'%');const number=$('.resource-emblem b',b);number.textContent=Math.floor(hp);number.classList.toggle('two-digits',hp>=10);b.setAttribute('aria-label',`체력 ${Math.floor(hp)} / 30`);}
  {const need=$('[data-resource="0"] .mana');const n=selected&&game.hand[0].includes(selected)?game.cost(0,selected):0;need.style.setProperty('--need',Math.min(10,n));need.classList.toggle('has-need',n>0);need.classList.toggle('short',n>game.mana[0]+1e-9);}
  
  const alive=new Set(game.units.flat().map(u=>u.id));
  for(const[id,el]of units)if(!alive.has(id)){el.classList.add('departing');el.style.pointerEvents='none';gone.set(id,el);later(()=>{el.remove();gone.delete(id);},450);units.delete(id);}
  for(const p of [0,1]){const main=game.units[p].filter(u=>u.zone==='main'),side=game.units[p].filter(u=>u.zone==='side');for(const u of [...main,...side]){
    const pos=u.zone==='main'?main.indexOf(u):side.indexOf(u),cell=$(`.cell[data-owner="${p}"][data-zone="${u.zone}"][data-pos="${pos}"]`);let el=units.get(u.id);
    if(!el){const box=document.createElement('div');box.innerHTML=card(u.name,{unit:u,level:u.c.level,lazy:false});el=box.firstElementChild;el.dataset.owner=p;units.set(u.id,el);el.classList.add('spawned');later(()=>el.classList.remove('spawned'),600);}
    if(el.parentElement!==cell){const old=el.isConnected?el.getBoundingClientRect():null;cell.append(el);if(old){const now=el.getBoundingClientRect();el.animate([{transform:`translate(${(old.left-now.left)/scale}px,${(old.top-now.top)/scale}px)`},{transform:'translate(0,0)'}],{duration:450,easing:'cubic-bezier(.2,.7,.2,1)'});}}
    $('.cost b',el).textContent=Math.max(0,u.hp);$('.cost',el).classList.toggle('cost-multi',u.hp>=10);const badge=$('.status',el);badge.textContent=u.shield?`🛡 ${u.shield}`:u.stun>game.t?'빙결/기절':u.cold>game.t?'냉기':u.move_until>game.t?'이동':`${u.c.atk}`;badge.classList.toggle('wide',badge.textContent.length>2);
    el.setAttribute('aria-label',`${u.name} · 체력 ${u.hp} · 공격 ${u.c.atk}`);
    el.classList.toggle('shielded',u.shield>0);el.classList.toggle('frozen',u.cold>game.t);el.classList.toggle('stunned',u.stun>game.t);el.classList.toggle('moving',u.move_until>game.t);el.classList.toggle('burning',u.dots.length>0);
    $('.cooldown i',el).style.setProperty('--progress',Math.max(0,Math.min(100,(1-(u.attack-game.t)/u.c.interval)*100))+'%');
  }}
  const hand=$('.hand'),key=game.hand[0].join('|');if(hand.dataset.key!==key&&!drag){const prev=new Set($$('.hand .card').map(el=>el.dataset.card));hand.dataset.key=key;hand.innerHTML=game.hand[0].map(n=>card(n,{hand:true,lazy:false})).join('');$$('.card',hand).forEach(el=>{if(!prev.has(el.dataset.card))el.classList.add('drawing');});}
  $$('.hand .card').forEach(el=>{el.classList.toggle('selected',el.dataset.card===selected);el.classList.toggle('unaffordable',game.cost(0,el.dataset.card)>game.mana[0]);$('.cost b',el).textContent=game.cost(0,el.dataset.card);$('.cost',el).classList.toggle('cost-multi',game.cost(0,el.dataset.card)>=10);el.setAttribute('aria-label',`${el.dataset.card} · 마나 ${game.cost(0,el.dataset.card)}`);});
  if(selected&&!game.hand[0].includes(selected)){selected=null;flashTarget=null;}
  updateObjects();updateHint();flushEvents();
  if(game.finished&&!$('.result'))showResult();
}
function updateObjects(){
  const o=game.obj;for(const el of $$('.object-timer')){const kind=el.dataset.objTimer;const next=kind==='dragon'?(game.t<540?540:game.t<720?720:900):kind==='crab'?180:360;el.classList.toggle('active',o?.kind===kind);$('span',el).textContent=o?.kind===kind?clock(o.end-game.t):next>game.t?clock(next-game.t):'—';}
  for(const el of $$('.cell[data-zone="object"]')){const key=o?`${o.kind}:${o.hp}`:'';if(el.dataset.key===key)continue;el.dataset.key=key;$('.objective',el)?.remove();if(o)el.insertAdjacentHTML('beforeend',`<button class="objective" data-object="true" aria-label="공용 오브젝트 ${o.hp} 체력"><img src="${asset(o.kind==='crab'?'rockcrab_icon':o.kind==='blue'?'biue_icon':o.kind+'_icon')}" alt=""><div class="obj-hp"><i style="width:${o.hp/o.max*100}%"></i></div><span>공용 ${Math.ceil(o.hp)} / ${o.max}</span></button>`);}
}
function updateHint(){
  const hint=$('.hint');if(!hint)return;const c=selected?cards[selected]:null,actions=selected?game.actions(0).filter(a=>a.name===selected):[];
  $$('.cell').forEach(el=>el.classList.toggle('drop-ok',!!c&&c.kind==='champion'&&el.dataset.owner==='0'&&actions.some(a=>a.zone===el.dataset.zone&&a.pos===Number(el.dataset.pos))));
  let html=c?`<b>${esc(selected)}</b> · ${c.kind==='champion'?'초록색 칸을 선택하세요.':esc(c.description)}`:'카드를 끌어 필드에 배치하세요 · 카드 선택 후 클릭으로도 배치할 수 있습니다.';
  if(c&&c.kind!=='champion'){
    if(actions.some(a=>a.target===null))html+=`<br><button data-action="cast">사용하기 · 마나 ${game.cost(0,selected)}</button>`;
    else if(['cycle','deathdelay'].includes(c.effect))html+=`<br>${actions.map((a,i)=>`<button data-target-choice="${i}">${esc(a.target)}</button>`).join('')}`;
    else html+=`<br>${c.effect==='flash'?(flashTarget?'이동할 아군 중앙 위치를 선택하세요.':'이동시킬 아군 카드를 선택하세요.'):'대상 카드를 클릭하세요.'}`;
  }
  if(c&&!actions.length)html+='<br>마나가 부족하거나 사용 가능한 대상이 없습니다.';
  if(selected)html+='<button data-action="cancel">취소</button>';
  if(game.scout[0][1]>game.t)html+=`<br>정찰: ${game.scout[0][0].map(esc).join(' · ')}`;
  if(hint.innerHTML!==html)hint.innerHTML=html;
}
function selectCard(name){if(paused||game.finished)return;selected=selected===name?null:name;flashTarget=null;sound.play('click');sync();}
function playAction(a){if(paused||game.finished||!a)return false;const ok=game.play(0,a);if(ok){game.resolve();selected=null;flashTarget=null;sync();}else toast('지금 사용할 수 없는 카드 또는 대상입니다.');return ok;}
function useTarget(el){if(!selected||!game||paused||game.finished)return;const c=cards[selected],acts=game.actions(0).filter(a=>a.name===selected),cell=el.closest('.cell'),unitEl=el.closest('[data-unit]');let a;
  if(c.kind==='champion'&&cell&&cell.dataset.owner==='0')a=acts.find(a=>a.zone===cell.dataset.zone&&a.pos===Number(cell.dataset.pos));
  else if(c.effect==='flash'&&unitEl){if(!flashTarget){const id=Number(unitEl.dataset.unit);if(acts.some(a=>a.target===id)){flashTarget=id;updateHint();return;}}else if(cell?.dataset.owner==='0')a=acts.find(a=>a.target===flashTarget&&a.pos===Number(cell.dataset.pos));}
  else if(unitEl)a=acts.find(a=>a.target===Number(unitEl.dataset.unit));
  else if(el.closest('[data-object]')&&c.effect==='smite')a=acts.find(a=>a.target===null);
  if(a)playAction(a);
}
function addLog(message,{actor='',art=''}={}){
  logs.push({message,actor,art});logs=logs.slice(-20);
  const el=$('.battle-log');if(!el)return;
  const newest=logs.at(-1);
  const image=newest.art?`<img class="battle-log-art" src="${esc(newest.art)}" alt="" loading="eager" decoding="async">`:'';
  el.innerHTML=`<div class="battle-log-event">${image}<span class="battle-log-message">${newest.actor?`<b>${esc(newest.actor)}:</b> `:''}${esc(newest.message)}</span></div>`;
  el.classList.remove('battle-log-in');void el.offsetWidth;el.classList.add('battle-log-in');fadeLogLater();
}
// ───────── 전투 이펙트 (v8: 입자 이펙트는 전부 Effekseer 3D) ─────────
let efk=null;const gone=new Map(),manaSeen=[null,null];
// 색 팔레트 [주색, 보조색]: 카드 테두리 발광과 이펙트 색 물들이기에 쓴다
const PAL={
  fire:[[255,110,30],[255,205,90]],ice:[[110,200,255],[215,245,255]],light:[[255,225,130],[255,252,220]],
  volt:[[185,140,255],[238,225,255]],shadow:[[190,35,60],[70,10,25]],nature:[[70,245,170],[200,255,230]],
  blood:[[235,40,55],[255,150,140]],steel:[[200,215,235],[255,255,255]],sand:[[240,195,80],[255,238,185]],
  arcane:[[105,160,255],[255,238,160]],fae:[[225,125,255],[255,212,255]],wind:[[140,238,215],[232,255,248]],
  rock:[[200,145,90],[245,212,160]],star:[[125,120,255],[228,220,255]],spirit:[[55,228,160],[195,255,228]],
  gem:[[150,218,255],[255,190,238]],dark:[[150,75,230],[80,30,120]],heal:[[90,240,130],[215,255,205]],
  shield:[[90,170,255],[205,232,255]],gold:[[255,200,70],[255,244,190]],white:[[230,240,255],[255,255,255]],
};
const rnd=(a,b)=>a+Math.random()*(b-a);
const unitEl=id=>units.get(id)||gone.get(id);
function rectOf(el){if(!el||!el.isConnected)return{x:640,y:400,w:68,h:105};const r=el.getBoundingClientRect(),s=$('.scene').getBoundingClientRect();return{x:(r.left+r.width/2-s.left)/scale,y:(r.top+r.height/2-s.top)/scale,w:r.width/scale,h:r.height/scale};}
const point=rectOf;
// 챔피언별 색과 기본 공격 방식 (melee=달려들어 베기, shot=물리 투사체, magic=마법 구슬)
const WARM=new Set(['fire','gold','sand','light','blood','rock']);
const T=(key,basic)=>({key,pal:PAL[key],basic,warm:WARM.has(key)});
const THEMES={'가렌':T('gold','melee'),'말파이트':T('rock','melee'),'애니':T('fire','magic'),'레오나':T('light','melee'),'애쉬':T('ice','shot'),'세주아니':T('ice','melee'),'케이틀린':T('steel','shot'),'시비르':T('sand','shot'),'직스':T('fire','magic'),'미스 포츈':T('blood','shot'),'워윅':T('blood','melee'),'소라카':T('heal','magic'),'마스터 이':T('nature','melee'),'이즈리얼':T('arcane','magic'),'알리스타':T('dark','melee'),'모르가나':T('dark','magic'),'블리츠크랭크':T('gold','melee'),'브라움':T('ice','melee'),'잔나':T('wind','magic'),'룰루':T('fae','magic'),'럭스':T('light','magic'),'케넨':T('volt','magic'),'아리':T('fae','magic'),'제드':T('shadow','melee'),'야스오':T('wind','melee'),'오리아나':T('arcane','magic'),'쓰레쉬':T('spirit','melee'),'킨드레드':T('gem','shot'),'베인':T('steel','shot'),'아지르':T('sand','shot'),'아우렐리온 솔':T('star','magic'),'오른':T('fire','melee'),'리산드라':T('ice','magic'),'애니비아':T('ice','magic'),'누누':T('ice','melee'),'트런들':T('ice','melee'),'브랜드':T('fire','magic'),'타릭':T('gem','melee'),'람머스':T('gold','melee'),'카르마':T('nature','magic')};
const themeOf=name=>THEMES[name]||T('steel','melee');
const CLAIMS={selfheal:['heal'],selfshield:['buff'],heal:['heal'],stun:['cc'],cold:['cc'],stunaoe:['cc'],coldaoe:['cc'],drain:['heal'],frostdrain:['heal'],consume:['heal','cc'],pull:['move'],hook:['move'],rotate:['move'],swap:['move'],ward:['buff'],shieldnext:['buff'],shieldfront:['buff'],boost:['buff'],rescue:['buff','move'],guardfront:['buff'],rally:['buff'],teamshield:['buff'],teamguard:['buff'],thorns:['buff'],haste:['buff'],burn:['cc']};
// 카드 자체의 반응(입자 아님): 숫자, 테두리 발광, 번쩍임, 달려들기, 밀려나기, 화면 흔들림
function floatText(type,pos,value){const layer=$('.fxlayer');if(!layer||layer.children.length>60)return;const node=document.createElement('span');node.className='fxfloat '+type;node.textContent=typeof value==='number'?(type==='heal'?'+':'−')+value:value;node.style.cssText=`left:${pos.x+rnd(-8,8)}px;top:${pos.y-pos.h*.18}px`;layer.append(node);later(()=>node.remove(),950);}
function pulse(el,cls,ms=500){if(!el)return;el.classList.remove(cls);void el.offsetWidth;el.classList.add(cls);later(()=>el.classList.remove(cls),ms);}
function glowCard(el,pal,ms=900){if(!el)return;el.style.setProperty('--glow',`rgb(${pal[0]})`);el.classList.add('vglow');clearTimeout(el._glow);el._glow=later(()=>el.classList.remove('vglow'),ms);}
function lunge(el,to,amount=.42,max=44){if(!el?.isConnected)return;const a=rectOf(el),dx=to.x-a.x,dy=to.y-a.y,d=Math.hypot(dx,dy)||1,m=Math.min(max,d*amount);el.animate([{transform:'translate(0,0)'},{transform:`translate(${dx/d*m}px,${dy/d*m}px) scale(1.07)`,offset:.38},{transform:'translate(0,0)'}],{duration:330,easing:'cubic-bezier(.3,0,.2,1)'});}
function recoil(el,from,amount=7,ms=220){if(!el?.isConnected||!el.animate)return;const a=rectOf(el),dx=a.x-from.x,dy=a.y-from.y,d=Math.hypot(dx,dy)||1;el.animate([{transform:'translate(0,0)'},{transform:`translate(${dx/d*amount}px,${dy/d*amount}px)`,offset:.3},{transform:'translate(0,0)'}],{duration:ms});}
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
function shake(power=1){if(calm)return;const m=2.5*power;$('.scene')?.animate([{transform:'translate(0,0)'},{transform:`translate(${m}px,${-m*.7}px)`},{transform:`translate(${-m}px,${m*.6}px)`},{transform:`translate(${m*.5}px,${m*.4}px)`},{transform:'translate(0,0)'}],{duration:230});}
function landHit(e,el,r,from,skill){pulse(el,skill?'vpetrify':'hurt',skill?560:320);if(from)recoil(el,from,skill?10:6);floatText('hit',r,e.value);sound.play('hit');if(e.value>=6)shake(Math.min(1.8,e.value/6));}
// ── 이펙트 파일 (Effekseer 공식 샘플, CC0) ──
const N={cold:'01_NextSoft01/MagicCold.efk',fire1:'01_NextSoft01/MagicFire1.efk',dark:'01_NextSoft01/MagicDark.efk',meteo:'01_NextSoft01/MagicMeteo.efk',thunder:'01_NextSoft01/MagicThunder.efk',tornado:'01_NextSoft01/MagicTornade.efk',water:'01_NextSoft01/MagicWater.efk',power:'01_NextSoft01/PowerUp.efk',sword2:'01_NextSoft01/Sword2.efk',potion:'01_NextSoft01/HealPotion2.efk',spear:'01_NextSoft01/Spear2.efk',
  blood:'01_Pierre02/BloodLance.efk',cosmic:'01_Pierre02/CosmicMist.efk',sacred:'01_Pierre02/Sword_Sacredlight.efk',storm:'01_Pierre02/Sword_Storm.efk',fireball:'01_Pierre02/FireBall.efk',feather:'01_Pierre02/FeatherBomb.efk',
  flame:'01_Pierre01/Flame.efk',sand:'01_Pierre01/HolySandstorm.efk',
  blades:'01_Suzuki01/002_sword_effect/sword.efk',snow:'01_Suzuki01/003_snowstorm_effect/snowstorm11.efk',orb:'01_Suzuki01/001_magma_effect/aura.efk',
  dust:'01_AndrewFM01/electric_dust.efk',
  dome1:'00_Version16/Barrior01.efkefc',dome2:'00_Version16/Barrior02.efkefc',dome3:'00_Version16/Barrior03.efkefc',aura:'00_Version16/Aura01.efkefc',
  spark:'00_Basic/Simple_Sprite_BillBoard.efkefc',prism:'00_Basic/Simple_Sprite_Fixed.efkefc',rays:'00_Basic/Simple_Sprite_FixedYAxis.efkefc',helix:'00_Basic/Simple_Track1.efkefc',
  light:'02_Tktk03/Light.efkefc'};
const C={gold:[255,205,90],ice:[150,220,255],pale:[215,240,255],red:[255,70,70],green:[130,255,150],pink:[255,150,230],purple:[190,120,255],orange:[255,150,60],blue:[120,170,255],lime:[190,255,120],silver:[225,232,245]};
const B={a:'base'}; // 바닥에서 솟는 이펙트
const LIFE={rays:650,prism:900,spark:900,helix:1100,aura:1400,dome1:1500,dome2:1500,dome3:1500,dust:900,power:1200,tornado:1500,sand:1600,cosmic:1800,light:2400,orb:900,fireball:700,flame:1300};
const HEAL=['light',{s:.7,...B,skip:70}]; // 빛 기둥 (샘플 앞부분의 대기 구간은 건너뜀)
// 챔피언별 스킬. travel=투사체(orb 구슬 | fast 빠른 탄 | bomb 포물선 폭탄), lunge=달려듦, fx=[이펙트, 위치(self|each|mid), 옵션]
const FX={
  '가렌':{fx:[['light','self',{s:.8,...B,skip:70,t:C.gold}]]},
  '말파이트':{fx:[['dome3','self',{s:.85,...B}]]},
  '애니':{travel:'orb',shake:.8,fx:[['fire1','each',{s:1.7,...B}],['flame','each',{s:.7}]]},
  '레오나':{lunge:1,fx:[['sacred','each',{s:.45}]]},
  '애쉬':{travel:'orb',fx:[['cold','each',{...B}]]},
  '세주아니':{lunge:1,fx:[['water','each',{s:.9,...B,t:C.ice}],['cold','each',{...B}]]},
  '케이틀린':{travel:'fast',fx:[['spear','each',{s:2,t:C.gold}],['dust','each',{s:.7,t:C.gold}]]},
  '시비르':{hit:350,fx:[['blades','mid',{s:.75}]]},
  '직스':{travel:'bomb',mid:1,shake:1.6,fx:[['flame','mid',{s:1.05}],['fire1','each',{s:1.4,...B,d:120}]]},
  '미스 포츈':{hit:380,fx:[['meteo','each',{...B}]]},
  '워윅':{lunge:1,fx:[['blood','each',{s:.5}],['potion','self',{s:1.5,t:C.red,d:320}]]},
  '소라카':{fx:[['spark','each',{s:.6}],['light','each',{s:.7,...B,skip:70,t:C.green}]]},
  '마스터 이':{lunge:1,fx:[['sword2','each',{s:1.8,t:C.lime}],['sword2','each',{s:1.8,t:C.lime,rot:1.6,d:110}],['sword2','each',{s:1.8,t:C.lime,rot:-1.2,d:220}]]},
  '이즈리얼':{travel:'orb',fx:[['spear','each',{s:2.2,t:[255,225,130]}],['dust','each',{s:.8,t:[255,225,130]}]]},
  '알리스타':{lunge:1,shake:1,fx:[['flame','each',{s:.8,t:C.purple}],['dust','each',{s:.8,t:C.purple}]]},
  '모르가나':{fx:[['dome2','each',{s:.85,...B,t:C.purple}]]},
  '블리츠크랭크':{travel:'fast',fx:[['dust','each',{s:.9,t:C.gold}],['spear','each',{s:1.6,t:C.gold}]]},
  '브라움':{fx:[['dome1','each',{s:.85,...B}]]},
  '잔나':{fx:[['tornado','each',{s:.9,...B}]]},
  '룰루':{fx:[['spark','each',{s:.8}],['power','each',{s:2.4,...B,t:C.pink}]]},
  '럭스':{travel:'orb',fx:[['prism','each',{s:.65}]]},
  '케넨':{shake:.8,fx:[['thunder','each',{s:1.1,...B}],['dust','each',{s:.7}]]},
  '아리':{travel:'orb',fx:[['helix','each',{s:.8,...B}]]},
  '제드':{lunge:2,fx:[['dark','each',{s:1.6}],['sword2','each',{s:1.8,t:C.red}]]},
  '야스오':{lunge:1,fx:[['tornado','each',{s:.9,...B}],['storm','each',{s:1.4,d:150}]]},
  '오리아나':{travel:'orb',mid:1,shake:1,fx:[['water','mid',{s:1.3,...B,t:C.blue}],['dust','each',{s:.8,t:C.blue}]]},
  '쓰레쉬':{fx:[['aura','each',{s:1.7,...B}]]},
  '킨드레드':{fx:[['spark','each',{s:.6}],['dome1','each',{s:.85,...B,t:C.pale}]]},
  '베인':{travel:'fast',fx:[['spear','each',{s:1.8,t:C.silver}],['spear','each',{s:1.8,t:C.silver,d:110}],['spear','each',{s:2.2,t:C.silver,d:220}]]},
  '아지르':{fx:[['sand','self',{s:.35}],['power','each',{s:2.4,...B,t:C.gold}]]},
  '아우렐리온 솔':{shake:1,fx:[['cosmic','mid',{s:.4}]]},
  '오른':{fx:[['fire1','self',{s:1.5,...B}],['dome2','each',{s:.85,...B,t:C.orange}]]},
  '리산드라':{fx:[['cold','each',{...B}],['water','each',{s:.8,...B,t:C.pale}]]},
  '애니비아':{fx:[['snow','mid',{s:.8,skip:50}],['cold','each',{...B}]]},
  '누누':{lunge:1,fx:[['cold','each',{...B}],['water','each',{s:.7,...B,t:C.pale}]]},
  '트런들':{lunge:1,fx:[['blood','each',{s:.45,t:C.ice}],['cold','each',{...B}]]},
  '브랜드':{travel:'orb',fx:[['fire1','each',{s:1.8,...B}]]},
  '타릭':{fx:[['rays','each',{s:.5,...B,life:900}],['dome1','each',{s:.85,...B,t:C.pink}]]},
  '람머스':{fx:[['dome3','self',{s:.7,...B,t:C.gold}],['dust','self',{s:.8,t:C.gold}]]},
  '카르마':{fx:[['aura','each',{s:1.7,...B}]]},
};
// 스킬과 무관하게 나오는 공통 연출
const G={heal:[HEAL[0],{...HEAL[1],t:C.green}],shield:['dome1',{s:.85,...B}],ward:['dome2',{s:.85,...B,t:C.purple}],guard:['dome1',{s:.85,...B,t:C.pale}],boost:['power',{s:2.4,...B,t:C.gold}],haste:['aura',{s:1.7,...B}],thorns:['dome3',{s:.7,...B,t:C.gold}],
  stun:['dust',{s:.8}],cold:['cold',{...B}],burn:['fire1',{s:1.6,...B}],delay:['dark',{s:1.5}],hit:['spear',{s:1.4}],melee:['sword2',{s:1.7}],ranged:['spear',{s:1.5}],magic:['dust',{s:.6}],death:['feather',{s:.45}],direct:['flame',{s:.75,t:C.red}]};
function E(key,rect,o={}){if(!efk?.ok||!rect)return false;const run=()=>efk?.play(N[key],rect,{scale:o.s??1,anchor:o.a||'center',tint:o.t||null,rot:o.rot||0,skip:o.skip||0,life:o.life||LIFE[key]||2600});if(o.d)later(run,o.d);else run();return true;}
const EG=(kind,rect,tint)=>{const g=G[kind];return g?E(g[0],rect,tint?{...g[1],t:tint}:g[1]):false;};
// 날아가는 투사체. 따뜻한 색 챔피언은 불덩이, 차가운 색 챔피언은 빛 구슬을 챔피언 색으로 물들여 쓴다
function fly(from,to,th,{dur=260,arc=0,size=1,onHit}={}){
  const done=()=>{try{onHit?.();}catch(err){console.error(err);}};
  if(!efk?.ok){later(done,dur);return;}
  efk.travel(N[th.warm?'fireball':'orb'],from,to,dur,{scale:(th.warm?.8:1.5)*size,tint:th.pal[0],arc,onHit:done});
}
const midOf=list=>({x:list.reduce((s,t)=>s+t.r.x,0)/list.length,y:list.reduce((s,t)=>s+t.r.y,0)/list.length,w:68,h:105});
// 대상 쪽 연출. quiet=스킬 전용 이펙트가 이미 재생된 경우 대상 쪽 공통 이펙트는 생략
function resolveEvent(e,el,r,{from=null,pal=null,skill=false,quiet=false}={}){
  if(e.done)return;e.done=true;
  switch(e.type){
    case 'hit':landHit(e,el,r,from,skill);if(!from&&!quiet)EG('hit',r);break;
    case 'heal':if(!quiet)EG('heal',r);glowCard(el,PAL.heal,1000);floatText('heal',r,e.value);sound.play('heal');break;
    case 'buff':{const k=e.effect,p=k==='thorns'?(pal||PAL.gold):k==='ward'?PAL.dark:k==='guard'?PAL.gem:k==='shield'?PAL.shield:k==='haste'?PAL.wind:PAL.gold;if(!quiet)EG(k,r);glowCard(el,p,1100);sound.play('heal');break;}
    case 'cc':{const k=e.effect==='burn'?'burn':e.effect==='cold'?'cold':e.effect==='delay'?'delay':'stun',p=k==='burn'?PAL.fire:k==='cold'?PAL.ice:k==='delay'?PAL.dark:PAL.volt;if(!quiet)EG(k,r);glowCard(el,p,1000);sound.play('cc');break;}
  }
}
function basicAttack(srcEl,dstEl,name,onHit){
  const th=themeOf(name),a=rectOf(srcEl),b=rectOf(dstEl);
  if(th.basic==='melee'){lunge(srcEl,b);later(()=>{EG('melee',b,th.pal[0]);onHit();},125);}
  else{recoil(srcEl,b,5,200);const d=Math.hypot(b.x-a.x,b.y-a.y);fly(a,b,th,{dur:Math.max(170,Math.min(300,d*.9)),size:.8,onHit:()=>{EG(th.basic==='magic'?'magic':'ranged',b,th.basic==='magic'?th.pal[0]:th.pal[1]);onHit();}});}
}
function playSkill(ab,cEl,tg){
  const spec=FX[ab.name]||{fx:[]},th=themeOf(ab.name),pal=th.pal,from=rectOf(cEl);
  glowCard(cEl,pal,1150);pulse(cEl,'casting',450);sound.play('ability');
  const land=t=>resolveEvent(t.e,t.el,t.r,{from,pal,skill:true,quiet:spec.fx.length>0});
  const seen=new Set(),targets=tg.filter(t=>t.el&&t.el!==cEl&&!seen.has(t.el)&&seen.add(t.el)),center=targets.length?midOf(targets):from;
  later(()=>{
    let wait=0;
    if(spec.lunge&&targets[0]){lunge(cEl,targets[0].r,spec.lunge>1?.75:.5,spec.lunge>1?110:60);wait=120;}
    if(spec.travel&&targets.length){wait=spec.travel==='bomb'?400:spec.travel==='fast'?130:260;(spec.mid?[{r:center}]:targets).forEach(t=>fly(from,t.r,th,{dur:wait,arc:spec.travel==='bomb'?46:0,size:spec.travel==='fast'?.7:1}));}
    later(()=>{
      for(const[key,where,o]of spec.fx){
        if(where==='self')E(key,from,o);else if(where==='mid'){if(targets.length)E(key,center,o);}
        else targets.forEach((t,i)=>E(key,t.r,{...o,d:(o.d||0)+i*90}));
      }
      tg.forEach((t,i)=>later(()=>land(t),(spec.hit??110)+i*60));
      if(spec.shake&&targets.length)shake(spec.shake);
    },wait);
  },170);
  later(()=>tg.forEach(land),1400);
}
// 스킬·스펠 카드 사용 연출
function castFx(e){
  const tEl=e.target?unitEl(e.target):null,r=tEl&&rectOf(tEl),foe=1-e.p,src=rectOf($(`[data-portrait="${e.p}"]`));sound.play('ability');
  const bar=p=>rectOf($(`[data-resource="${p}"] .mana .resource-emblem`)),deck=p=>rectOf($(`.deckstack.${p?'enemy':'own'}`)),cell=(p,z)=>rectOf($(`.cell[data-owner="${p}"][data-zone="${z}"]`));
  const cool={pal:PAL.arcane,warm:false},warm={pal:PAL.fire,warm:true},gold={pal:PAL.gold,warm:true},dark={pal:PAL.dark,warm:false};
  switch(e.effect){
    case 'flash':if(r){E('prism',r,{s:.6});pulse(tEl,'vflash',480);glowCard(tEl,PAL.light,800);}break;
    case 'ignite':if(r)fly(src,r,warm,{dur:300});break;
    case 'exhaust':if(r){E('dark',r,{s:1.6});glowCard(tEl,PAL.sand,1100);pulse(tEl,'vpetrify',700);}break;
    case 'cleanse':if(r){E(HEAL[0],r,{...HEAL[1],t:C.pale});glowCard(tEl,PAL.white,1100);}break;
    case 'smite':E('thunder',rectOf($('.objective')||cell(e.p,'object')),{s:1.8,...B});shake(1);break;
    case 'bank':case 'discount':{const b=bar(e.p);fly(src,b,cool,{dur:320,size:.7,onHit:()=>E('spark',b,{s:.4})});break;}
    case 'manacut':{const b=bar(foe);fly(src,b,dark,{dur:320,onHit:()=>E('dark',b,{s:1.2})});break;}
    case 'cycle':case 'recruit':{const d=deck(e.p);fly(src,d,gold,{dur:320,size:.7,onHit:()=>E('spark',d,{s:.5})});break;}
    case 'scout':E('spark',rectOf($(`[data-portrait="${foe}"]`)),{s:.8});break;
    case 'deathdelay':{const d=deck(foe);fly(src,d,dark,{dur:340,onHit:()=>E('dark',d,{s:1.4})});break;}
    case 'raid':{const c=cell(foe,'side');fly(src,c,warm,{dur:300,onHit:()=>E('flame',c,{s:.7})});break;}
    case 'sidedelay':{const c=cell(foe,'side');fly(src,c,dark,{dur:300,onHit:()=>E('dark',c,{s:1.5})});break;}
    case 'campguard':E('dome1',cell(e.p,'object'),{s:.85,...B});break;
    case 'relocate':if(r){E('tornado',r,{s:.6,...B});glowCard(tEl,PAL.wind,900);}break;
  }
}
function flushEvents(){
  if(efk&&!efk.ok&&efk.error){const el=$('.fxstatus');if(el)el.textContent='3D 이펙트: 실행 중 오류로 꺼짐 · '+efk.error.slice(0,120);}
  const pending=events;events=[];if(!pending.length)return;
  const ownerOf=id=>{const el=unitEl(id);return el?Number(el.dataset.owner):null;},claimed=new Set();
  const info=i=>{const e=pending[i],el=unitEl(e.unit);return{e,el,r:rectOf(el)};};
  // 1) 스킬과 그 결과를 묶는다
  pending.forEach((ab,ai)=>{
    if(ab.type!=='ability')return;claimed.add(ai);const cEl=unitEl(ab.unit);if(!cEl)return;
    const owner=Number(cEl.dataset.owner),want=CLAIMS[ab.effect]||[],tg=[];
    pending.forEach((e,i)=>{if(claimed.has(i)||e.unit===undefined)return;
      if(e.type==='hit'){if(!e.basic&&e.source===ab.unit){claimed.add(i);tg.push(info(i));}}
      else if(want.includes(e.type)){const side=e.type==='heal'||e.type==='buff'||(e.type==='move'&&ab.effect==='rescue')?owner:1-owner;if(ownerOf(e.unit)===side){claimed.add(i);tg.push(info(i));}}});
    playSkill(ab,cEl,tg);
    addLog(`${ab.name} 스킬 발동`,{actor:owner?'상대':profile.name,art:cards[ab.name]?.art||''});
  });
  // 2) 나머지: 소환, 기본 공격, 스펠, 사망 등
  const basicSrc=new Set(pending.filter(e=>e.type==='hit'&&e.basic&&e.source).map(e=>e.source)),idle=[];
  pending.forEach((e,i)=>{
    if(claimed.has(i))return;const el=e.unit!==undefined?unitEl(e.unit):null,r=rectOf(el);
    switch(e.type){
      case 'spawn':pulse(el,'vflash',520);sound.play('spawn');break;
      case 'attack':if(e.object){const o=$('.objective');if(el&&o)basicAttack(el,o,el.dataset.card,()=>pulse(o,'vhurt',300));}else if(el&&!basicSrc.has(e.unit))idle.push(el);break;
      case 'hit':{const s=e.basic&&e.source?unitEl(e.source):null;if(s){const from=rectOf(s);basicAttack(s,el,s.dataset.card,()=>resolveEvent(e,el,r,{from}));}else resolveEvent(e,el,r);break;}
      case 'heal':case 'buff':case 'cc':case 'move':resolveEvent(e,el,r);break;
      case 'direct':{const port=$(`[data-portrait="${e.p}"]`),pr=rectOf(port);let done=false;
        const land=()=>{if(done)return;done=true;EG('direct',pr);floatText('hit',pr,e.value);pulse(port,'vhurt',420);shake(1.2);sound.play('hit');};
        const atk=idle.filter(x=>Number(x.dataset.owner)!==e.p);atk.forEach(a=>basicAttack(a,port,a.dataset.card,land));if(!atk.length)land();else later(land,700);break;}
      case 'cast':castFx(e);break;
      case 'recall':E(HEAL[0],r,{...HEAL[1],t:C.pale});break;
      case 'objectHit':{const o=$('.objective');if(o)floatText('hit',rectOf(o),Math.round(e.value*10)/10);break;}
      case 'play':addLog(`${e.name} 사용`,{actor:e.p?'상대':profile.name,art:cards[e.name]?.art||''});break;
      case 'death':EG('death',r);addLog(`${e.name} 전투 불능`,{actor:e.p?'상대':'아군',art:cards[e.name]?.art||''});break;
      case 'objective':showBanner(({crab:'바위게',blue:'블루',red:'레드',dragon:'드래곤'})[e.kind]+'가 등장했습니다','사이드에 카드를 배치하세요!');sound.play('banner');break;
      case 'objectiveEnd':showBanner(e.p===null?'오브젝트가 사라졌습니다':`${e.p?'상대':'아군'} 오브젝트 획득`,e.p===null?'보상 없이 다음 전투를 준비합니다.':'오브젝트 보상이 적용되었습니다.');break;
      case 'lateWarning':showBanner('최종 결전이 다가옵니다','10초 뒤 중앙 카드 사망 시 체력 3 감소');break;
      case 'mana':{const b=rectOf($(`[data-resource="${e.p}"] .mana .resource-emblem`));E('spark',b,{s:.4});floatText('heal',{...b,h:60},`마나 +${e.value}`);break;}
    }
  });
}
// 클래시 로얄식 마나: 확정된 칸은 선명하게, 차는 중인 칸은 반투명하게, 칸이 다 차면 번쩍
function renderMana(p,val){
  const bar=$(`[data-resource="${p}"] .mana`);if(!bar)return;val=Math.max(0,Math.min(10,val));
  const full=Math.floor(val+1e-6),frac=full>=10?0:val-full;bar.style.setProperty('--full',full);bar.style.setProperty('--frac',frac.toFixed(3));
  const prev=manaSeen[p];
  if(prev!==full){const number=$('.resource-emblem b',bar);number.textContent=full;number.classList.toggle('two-digits',full>=10);bar.setAttribute('aria-label',`마나 ${full} / 10`);
    if(prev!==null){bar.classList.remove('gain','spend');void bar.offsetWidth;bar.classList.add(full>prev?'gain':'spend');}
    manaSeen[p]=full;}
}
function showBanner(title,sub){$('.banner')?.remove();clearTimeout(bannerTimer);$('.scene').insertAdjacentHTML('beforeend',`<div class="banner" role="status"><b>${esc(title)}</b><small>${esc(sub)}</small></div>`);bannerTimer=setTimeout(()=>$('.banner')?.remove(),3200);}
function showResult(){if(game.winner===0){if(!save.wins.includes(stage.index))save.wins.push(stage.index);save.unlocked=Math.max(save.unlocked,Math.min(10,stage.index+1));persist();}sound.play(game.winner===0?'win':'lose');$('.scene').insertAdjacentHTML('beforeend',`<div class="pause-shade"><section class="result"><h2>${game.winner===null?'무승부':game.winner===0?'승리':'패배'}</h2><p>스테이지 1-${stage.index} · ${clock(game.t)}<br>남은 체력 ${Math.max(0,game.hp[0])} : ${Math.max(0,game.hp[1])}<br>${game.winner===0&&stage.index<10?'다음 전투가 열렸습니다.':'덱을 바꾸어 다시 도전할 수 있습니다.'}</p><button class="whitebtn" data-action="retry">다시 도전</button><button class="linebtn" data-action="to-stages">스테이지 선택</button><p class="report">연습 결과입니다. 실제 재화와 랭크는 변하지 않습니다.</p></section></div>`);}
function pause(reason='잠시 쉬어갈까요?'){if(!game||game.finished||paused)return;paused=true;dragCancel();$('.scene').insertAdjacentHTML('beforeend',`<div class="pause-shade"><section class="result"><h2>일시정지</h2><p>${esc(reason)}</p><button class="whitebtn" data-action="resume">계속하기</button><button class="linebtn" data-action="to-stages">스테이지로</button></section></div>`);}
function help(){pause('중앙 5칸은 자동 전투, 왼쪽 사이드 1칸은 공용 오브젝트를 공격합니다. 마나 1은 4초마다 회복됩니다. 카드 정보를 보려면 손패를 길게 보거나 덱 도감을 이용하세요. 상대 체력을 0으로 만들면 승리합니다.');}
// Fixed 50ms simulation; display animation follows the browser frame clock.
function frame(now){const dt=Math.min(100,Math.max(0,now-last));last=now;if(game&&!paused&&!game.finished&&view==='battle'){accum+=dt*battleSpeed;let changed=false;while(accum>=50&&!game.finished){accum-=50;game.tick(.05);changed=true;}if(changed&&(events.length||now-lastSync>=100)){sync();lastSync=now;}animateResources();}raf=requestAnimationFrame(frame);}
function animateResources(){
  const t=game.t+accum/1000;
  for(const p of [0,1])renderMana(p,Math.min(Math.floor(game.mana[p]+1e-6)+.999,game.mana[p]+accum/1000*.25));
  for(const u of game.units.flat()){const el=units.get(u.id);if(!el)continue;const progress=Math.max(0,Math.min(1,1-(u.attack-t)/u.c.interval));$('.cooldown i',el).style.setProperty('--progress',progress*100+'%');}
}

function dragCancel(){if(drag){drag.ghost?.remove();drag=null;}$$('.drop-over').forEach(el=>el.classList.remove('drop-over'));}
let suppressClick=false;
root.addEventListener('pointerdown',e=>{sound.unlock();const el=e.target.closest('.hand .card');if(!el||!game||paused||game.finished||e.button!==0)return;drag={name:el.dataset.card,x:e.clientX,y:e.clientY,id:e.pointerId,ghost:null};});
window.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;if(!drag.ghost&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7){selected=drag.name;flashTarget=null;const box=document.createElement('div');box.innerHTML=card(drag.name,{lazy:false});drag.ghost=box.firstElementChild;drag.ghost.classList.add('ghost');drag.ghost.style.width=82.3*scale+'px';drag.ghost.style.height=126.8*scale+'px';document.body.append(drag.ghost);updateHint();}if(drag.ghost){e.preventDefault();drag.ghost.style.left=e.clientX+'px';drag.ghost.style.top=e.clientY+'px';$$('.drop-over').forEach(x=>x.classList.remove('drop-over'));document.elementFromPoint(e.clientX,e.clientY)?.closest('.cell.drop-ok')?.classList.add('drop-over');}},{passive:false});
window.addEventListener('pointerup',e=>{if(!drag)return;const moved=!!drag.ghost;const target=document.elementFromPoint(e.clientX,e.clientY);dragCancel();if(moved){suppressClick=true;later(()=>suppressClick=false,100);if(target)useTarget(target);sync();}});
window.addEventListener('pointercancel',dragCancel);
root.addEventListener('pointerover',e=>{const c=e.target.closest('.card');if(c&&!c.contains(e.relatedTarget)){sound.play('hover');if(view==='battle'){const entry=cards[c.dataset.card];$('.battle-tooltip')?.remove();$('.scene').insertAdjacentHTML('beforeend',`<div class="battle-tooltip"><b>${esc(entry.name)}</b><p>${esc(entry.description||descriptions[entry.effect])}</p><small>마나 ${entry.cost} · ${entry.kind==='champion'?`공격 주기 ${entry.interval}초 · `:''}스킬 ${entry.cd}초</small></div>`);}}});
root.addEventListener('pointerout',e=>{const c=e.target.closest('.card');if(c&&!c.contains(e.relatedTarget))$('.battle-tooltip')?.remove();});
root.addEventListener('click',e=>{
  if(suppressClick)return;const el=e.target.closest('button,a,.cell');if(!el)return;sound.unlock();if(el.tagName==='BUTTON')sound.play('click');
  const action=el.dataset.action;
  if(action){switch(action){
    case 'deck':renderDeck();break;case 'stages':renderStages();break;case 'codex':codex();break;
    case 'close':closePanel();break;case 'soon':toast('이번 테스트는 덱 편집과 스테이지 1을 제공합니다.');break;case 'stage-soon':toast('스테이지 2~4는 다음 테스트에서 열립니다.');break;
    case 'record':toast(`데마시아 ${save.wins.length}/10 클리어 · 다음 도전 1-${save.unlocked}`);break;
    case 'sound':sound.muted=!sound.muted;save.muted=sound.muted;persist();if(view==='lobby')lobby();else if(view==='battle')el.textContent=sound.muted?'소리 켜기':'소리 끄기';break;
    case 'info-close':$('.info-panel')?.remove();break;case 'preview-close':$('.deck-preview')?.remove();break;
    case 'cancel':selected=null;flashTarget=null;sync();break;
    case 'cast':playAction(game.actions(0).find(a=>a.name===selected&&a.target===null));break;
    case 'speed':battleSpeed=battleSpeed===2?1:2;el.textContent=`전투 ${battleSpeed}배`;break;
    case 'pause':pause();break;case 'quit':pause('전투를 나가면 이번 진행은 저장되지 않습니다.');break;case 'help':help();break;
    case 'resume':paused=false;accum=0;last=performance.now();$('.pause-shade')?.remove();break;
    case 'retry':start(stage.index);break;case 'to-stages':lobby();renderStages();break;
  }return;}
  if(el.dataset.deck!==undefined){deckIndex=Number(el.dataset.deck);chosenSlot=-1;renderDeck();return;}
  if(el.dataset.stageDeck!==undefined){deckIndex=Number(el.dataset.stageDeck);renderStages();return;}
  if(el.dataset.filter){filter=el.dataset.filter;renderDeck();return;}
  if(e.target.closest('.card-info')){const source=e.target.closest('.card');if(source){info(source.dataset.card);return;}}
  if(el.dataset.info){info(el.dataset.info);return;}
  if(el.dataset.upgrade){practiceUpgrade(el.dataset.upgrade);return;}
  if(el.dataset.equip){equip(el.dataset.equip);return;}
  if(el.dataset.stage){start(Number(el.dataset.stage));return;}
  if(el.dataset.preview){preview(Number(el.dataset.preview));return;}
  if(el.dataset.targetChoice!==undefined){playAction(game.actions(0).filter(a=>a.name===selected)[Number(el.dataset.targetChoice)]);return;}
  if(view==='deck'&&el.dataset.card){const slot=el.closest('.deck-slot');if(slot){chosenSlot=Number(slot.dataset.slot);$$('.deck-slot').forEach(x=>x.classList.toggle('picked',x===slot));if($('.deck-footer'))$('.deck-footer').textContent='오른쪽에서 같은 종류의 카드를 골라 장착하세요.';}else if(pop===el.dataset.card&&$('.card-pop'))clearCardPop();else showCardPop(el.dataset.card,el.closest('.collection-item'));return;}
  if(view==='codex'&&el.dataset.card){info(el.dataset.card);return;}
  if(view==='battle'){if(el.dataset.hand)selectCard(el.dataset.card);else useTarget(el);}
});
root.addEventListener('scroll',e=>{if(e.target?.matches?.('.collection')&&pop&&!placeCardPop())clearCardPop();},true);
root.addEventListener('change',e=>{if(e.target.id==='test-level'){save.level=Number(e.target.value);persist();renderDeck();}});
root.addEventListener('keydown',e=>{if(e.target.matches('.chatbox input')&&e.key==='Enter'){const text=e.target.value.trim();if(text){const div=$('.chatbox div');div.textContent=`${profile.name}: ${text}`;e.target.value='';sound.play('click');}return;}});
window.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('.info-panel'))$('.info-panel').remove();else if(view==='battle'){if(selected){selected=null;flashTarget=null;sync();}else pause();}else closePanel();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&game&&!game.finished)pause('다른 탭으로 이동하여 연습 전투를 멈췄습니다.');});
window.addEventListener('resize',resize);
function loadSiteFont(){
  if(parent===window)return;
  try{const font=getComputedStyle(parent.document.body).getPropertyValue('--font-noto-sans-kr').trim();const faces=[];
    function collect(rules,base){for(const rule of rules){if(rule.type===CSSRule.FONT_FACE_RULE)faces.push(rule.cssText.replace(/url\(["']?([^"')]+)["']?\)/g,(_,url)=>`url("${new URL(url,base).href}")`));else if(rule.cssRules)collect(rule.cssRules,base);}}
    for(const sheet of parent.document.styleSheets){try{collect(sheet.cssRules,sheet.href||parent.document.baseURI);}catch{}}
    const style=document.createElement('style');style.textContent=faces.join('\n');document.head.append(style);
    if(font)document.documentElement.style.setProperty('--game-font',font);
  }catch(error){console.warn('게임 폰트 연결 실패',error);}
}
loadSiteFont();
for(const type of ['error','unhandledrejection'])window.addEventListener(type,e=>{const el=$('.fxerror');if(el)el.textContent='오류: '+String(e.reason?.message||e.message||e.reason||'알 수 없음').slice(0,140);});
window.addEventListener('pagehide',()=>{cancelAnimationFrame(raf);timeouts.forEach(clearTimeout);sound.close();});
try{
  profile=JSON.parse($('#profile')?.textContent||'{}');if(!profile.id)throw Error('관리자 정보를 확인할 수 없습니다.');
  const response=await fetch('/lotocard/data.json?v=4');if(!response.ok)throw Error('카드 데이터를 불러오지 못했습니다.');data=await response.json();cards=Object.fromEntries([...data.champions,...data.skills,...data.spells].map(c=>[c.name,c]));save=loadSave();sound.muted=save.muted;lobby();last=performance.now();raf=requestAnimationFrame(frame);
}catch(error){root.textContent=`롤토카드를 열 수 없습니다: ${error.message}. 새로고침 후 다시 시도해주세요.`;}
