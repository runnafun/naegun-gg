'use client';
import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react';
import {currentTeam,TURNS,BAN_SECONDS,isConnected,connectedCount,type Room,type Player,type Ban} from '@/app/lib/draft/engine';
import './draft.css';
type View=Room&{me:string;serverTime:number;banReady:boolean[]};
function Avatar({p}:{p:Player}){return <span className="draft-avatar"><img src={p.avatar} alt="" onError={e=>{if(!e.currentTarget.dataset.fallback){e.currentTarget.dataset.fallback="1";e.currentTarget.src="/images/draft-default-profile.png"}}}/>{p.frame&&<img className="draft-frame" src={p.frame} alt="장착 테두리"/>}</span>}
function PortraitBackground({p}:{p:Player}){return <img className="draft-portrait-bg" src={p.background||p.avatar} alt="" onError={e=>{const img=e.currentTarget;if(!img.dataset.fallback){img.dataset.fallback='1';img.src=p.avatar}else if(img.dataset.fallback==='1'){img.dataset.fallback='2';img.src='/images/draft-default-profile.png'}}}/>}
function RankBadge({rank,image}:{rank:string;image?:string}){return <img className="draft-rank-image" src={image??`/images/${rank}_RANK.png`} alt={`${rank} 랭크`}/>}
function SmoothTimer({deadline,duration,offset}:{deadline:number;duration:number;offset:React.RefObject<number>}){
 const bar=useRef<HTMLElement>(null);
 useEffect(()=>{let frame:number;const tick=()=>{if(bar.current)bar.current.style.transform=`scaleX(${Math.max(0,Math.min(1,(deadline-Date.now()-offset.current)/(duration*1000)))})`;frame=requestAnimationFrame(tick)};tick();return()=>cancelAnimationFrame(frame)},[deadline,duration,offset]);
 return <div className="draft-timer"><i ref={bar}/></div>
}
export default function DraftClient({code}:{code:string}){
 const [r,setR]=useState<View|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[now,setNow]=useState(Date.now());
 const [selected,setSelected]=useState<string[]>([]),[confirm,setConfirm]=useState(false),[text,setText]=useState(''),[query,setQuery]=useState(''),[round,setRound]=useState(1),[highlight,setHighlight]=useState(0),[choice,setChoice]=useState<Omit<Ban,'round'>|null>(null),[list,setList]=useState<Omit<Ban,'round'>[]>([]);
 const dealGrid=useRef<HTMLDivElement>(null),musicRef=useRef<HTMLAudioElement>(null),musicWanted=useRef(true);
 const [dealing,setDealing]=useState(false),[musicPlaying,setMusicPlaying]=useState(false);
 const flights=useRef<{id:string;box:DOMRect;clone:HTMLElement}[]>([]);
 const current=useRef<View|null>(null),offset=useRef(0),alive=useRef(true),chatBottom=useRef<HTMLDivElement>(null);
 function accept(v:View){if(!alive.current)return;if(current.current&&v.revision<current.current.revision)return;offset.current=v.serverTime-Date.now();
 const previous=current.current;
 if(previous?.phase==='PICK')for(const id of v.teams.flat().filter(id=>!previous.teams.flat().includes(id))){
  const source=Array.from(document.querySelectorAll<HTMLElement>('.draft-deal-cell')).find(el=>el.dataset.player===id)?.querySelector<HTMLElement>('.draft-card');
  if(source)flights.current.push({id,box:source.getBoundingClientRect(),clone:source.cloneNode(true) as HTMLElement});
 }
 v={...v,players:v.players.map(p=>({...p,background:`/api/draft/${code}/portrait?player=${encodeURIComponent(p.id)}`,avatar:`/api/draft/${code}/portrait?player=${encodeURIComponent(p.id)}&kind=icon`}))};current.current=v;setR(v)}
 async function send(action:string,extra:Record<string,unknown>={}){
  setBusy(true);setError('');try{const res=await fetch(`/api/draft/${code}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,revision:current.current?.revision,...extra}),signal:AbortSignal.timeout(8000)});const v=await res.json();if(!res.ok)throw Error(v.error);accept(v);if(action!=='CHAT'){setConfirm(false);setSelected([])}return true}catch(e){setError(e instanceof Error?e.message:'요청 실패');return false}finally{setBusy(false)}
 }
 useEffect(()=>{alive.current=true;let timer:ReturnType<typeof setTimeout>,running=false,lastBeat=0,failures=0;
  async function poll(){if(!alive.current||running)return;running=true;try{
   const beat=current.current?.players.some(p=>p.id===current.current?.me)&&Date.now()-lastBeat>5000&&current.current?.phase==='WAITING';
   const res=await fetch(`/api/draft/${code}`,beat?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'HEARTBEAT'}),signal:AbortSignal.timeout(7000)}:{cache:'no-store',signal:AbortSignal.timeout(7000)});
   if(res.status===401){location.href=`/api/auth/discord?next=${encodeURIComponent(location.pathname)}`;return}
   const v=await res.json();if(!res.ok){if(String(v.error).startsWith('명단 변경 중')){current.current=null;setR(null);setSelected([]);setConfirm(false);}throw Error(v.error);}if(beat)lastBeat=Date.now();if(failures)setError('');accept(v);failures=0;
  }catch(e){failures++;if(alive.current)setError(e instanceof Error?e.message:'연결 재시도 중')}finally{running=false;if(alive.current)timer=setTimeout(poll,failures?Math.min(5000,1000*failures):current.current&&!current.current.players.some(p=>p.id===current.current?.me)?1500:400)}}
  void poll();const clock=setInterval(()=>setNow(Date.now()+offset.current),100);return()=>{alive.current=false;clearTimeout(timer);clearInterval(clock)};
 },[code]);
 useEffect(()=>{setSelected([]);setConfirm(false)},[r?.phase,r?.turn]);
 useLayoutEffect(()=>{
  const pending=flights.current.splice(0),cleanups:(()=>void)[]=[];
  pending.forEach(({id,box,clone},index)=>{
   const target=Array.from(document.querySelectorAll<HTMLElement>('.draft-slot')).find(el=>el.dataset.player===id);if(!target)return;
   const end=target.getBoundingClientRect(),shell=document.createElement('div');shell.className='draft-flight';
   Object.assign(shell.style,{left:`${box.left}px`,top:`${box.top}px`,width:`${box.width}px`,height:`${box.height}px`});
   clone.classList.remove('selected');clone.style.animation='none';clone.style.width='100%';clone.style.height='100%';clone.style.aspectRatio='auto';
   const landing=target.cloneNode(true) as HTMLElement;landing.classList.add('draft-flight-landing');landing.style.animation='none';landing.style.width='100%';landing.style.height='100%';
   shell.append(clone,landing);document.querySelector('.draft-scene')?.append(shell);target.style.visibility='hidden';
   const timing={duration:780,delay:index*120,easing:'cubic-bezier(.22,.7,.18,1)',fill:'both' as FillMode};
   const move=shell.animate([{transform:'translate(0,0)',width:`${box.width}px`,height:`${box.height}px`},{transform:`translate(${end.left-box.left}px,${end.top-box.top}px)`,width:`${end.width}px`,height:`${end.height}px`}],timing);
   clone.animate([{opacity:1,offset:0},{opacity:1,offset:.35},{opacity:0,offset:1}],timing);
   landing.animate([{opacity:0,offset:0},{opacity:0,offset:.3},{opacity:1,offset:1}],timing);
   const finish=()=>{shell.remove();target.style.visibility='';};cleanups.push(finish);void move.finished.then(finish,finish);
  });
  // Flights finish independently: polling and chat revisions must not cancel them.
 },[r?.revision]);

 // Animate the eight outer card cells once on entry, independent of rerenders and selection turns.
 useLayoutEffect(()=>{
  if(r?.phase!=='PICK'||!dealGrid.current)return;
  const grid=dealGrid.current, cells=Array.from(grid.querySelectorAll<HTMLElement>('.draft-deal-cell:not(.draft-picked)'));
  const bounds=grid.getBoundingClientRect();let cancelled=false;const animations:Animation[]=[];
  setDealing(true);
  for(const cell of cells)cell.style.opacity='0';
  const images=Array.from(grid.querySelectorAll('img'));
  void Promise.race([Promise.all(images.map(img=>img.decode().catch(()=>{}))),new Promise(resolve=>setTimeout(resolve,700))]).then(()=>{
   if(cancelled)return;
   cells.forEach((cell,i)=>{
    const box=cell.getBoundingClientRect(),dx=bounds.left+bounds.width/2-(box.left+box.width/2),dy=bounds.top+bounds.height*.38-(box.top+box.height/2);
    const animation=cell.animate([
     {opacity:0,transform:`translate(${dx}px,${dy}px) rotate(-12deg) scale(.3)`,offset:0},
     {opacity:1,transform:`translate(${dx*.8}px,${dy*.8-35}px) rotate(-7deg) scale(.55)`,offset:.22},
     {opacity:1,transform:'translate(0,7px) rotate(0deg) scale(1.035)',offset:.82},
     {opacity:1,transform:'translate(0,0) rotate(0deg) scale(1)',offset:1},
    ],{duration:1000,delay:i*170,easing:'cubic-bezier(.16,.7,.22,1)',fill:'both'});
    animations.push(animation);
   });
   void Promise.all(animations.map(a=>a.finished.catch(()=>{}))).then(()=>{
    if(cancelled)return;for(const cell of cells)cell.style.opacity='1';for(const a of animations)a.cancel();setDealing(false);
   });
  });
  return()=>{cancelled=true;for(const a of animations)a.cancel();for(const cell of cells)cell.style.opacity='';};
 },[r?.phase]);
 useEffect(()=>{
  const audio=musicRef.current;if(!audio)return;audio.volume=.25;
  const unlock=()=>{if(musicWanted.current&&current.current?.phase!=='DONE')void audio.play().catch(()=>{});};
  document.addEventListener('pointerdown',unlock,{once:true});document.addEventListener('keydown',unlock,{once:true});
  return()=>{document.removeEventListener('pointerdown',unlock);document.removeEventListener('keydown',unlock);audio.pause();};
 },[!!r]);
 useEffect(()=>{if(r?.phase==='DONE'){musicWanted.current=false;musicRef.current?.pause();}},[r?.phase]);
 function toggleMusic(){const audio=musicRef.current;if(!audio)return;if(!audio.paused){musicWanted.current=false;audio.pause()}else{musicWanted.current=true;void audio.play().catch(()=>setError('음악을 불러오지 못했습니다. 잠시 후 음악 버튼을 다시 눌러주세요.'))}}

 useEffect(()=>{chatBottom.current?.parentElement?.scrollTo({top:chatBottom.current.parentElement.scrollHeight})},[r?.chat.length]);
 async function loadChampions(){try{const res=await fetch('/api/draft/champions');if(!res.ok)throw Error('챔피언 목록을 불러오지 못했습니다.');setList(await res.json())}catch(e){setError(String(e))}}
 useEffect(()=>{void loadChampions()},[]);
 if(!r)return <main className="draft-scene"><div className="draft-loading">{error||'팀 뽑기 방에 연결하고 있습니다…'}</div></main>;
 const watching=!r.players.some(p=>p.id===r.me);
 const meTeam=r.teams.findIndex(t=>t.includes(r.me)),captain=r.captains.indexOf(r.me),myPick=r.phase==='PICK'&&captain===currentTeam(r),mySide=r.phase==='SIDE'&&captain===r.first;
 const seconds=Math.max(0,Math.ceil((r.deadline-now)/1000));
 const drawSwapping=r.phase==='DRAW'&&r.deadline-now>2000;
 const drawElapsed=Math.max(0,5000-(r.deadline-now));
 const drawBeat=[0,140,280,420,560,720,900,1100,1340,1620,1940,2300,2700].filter(t=>drawElapsed>=t).length;
 const duration=r.phase==='SIDE'?10:r.phase==='PICK'?60:r.phase==='BAN'?BAN_SECONDS:10;
 const player=(id:string)=>r.players.find(p=>p.id===id)!;
 const pickName=r.phase==='PICK'?player(r.captains[currentTeam(r)]).name:'';
 const title=r.phase==='WAITING'?`연결을 기다리는 중입니다 (${connectedCount(r,now)}/10)`:r.phase==='DRAW'?'선후픽을 정하고 있습니다':r.phase==='SIDE'?`${player(r.captains[r.first]).name}님이 진영을 선택하고 있습니다.`:r.phase==='PICK'?`${pickName}님이 ${TURNS[r.turn].count}명을 선택하고 있습니다.`:r.phase==='BAN'?'밴 금지 챔피언과 라운드를 선택해주세요.':'밴 금지 챔피언';
 const options=query?list.filter(c=>c.name.includes(query.trim())).slice(0,7):[];
 const bubble=(id:string)=>r.chat.filter(c=>c.userId===id&&now-c.at<6000).at(-1)?.text;
 function card(p:Player,index:number,draw=false){const team=r!.captains.indexOf(p.id),first=team===r!.first;return <button type="button" key={p.id} style={{animationDelay:draw?'0ms':`${index*115}ms`, '--deal-x':`${(1.5-index%4)*180}px`, '--deal-y':`${-180-Math.floor(index/4)*130}px`, '--deal-rotate':`${(index%4-1.5)*14}deg`, '--draw-color':drawSwapping?((drawBeat+index)%2===0?'#79ed00':'#ed00ee'):(first?'#79ed00':'#ed00ee')} as CSSProperties} className={`draft-card ${draw?'draft-draw-card '+(first?'first':'second'):''} ${selected.includes(p.id)?'selected':''} ${draw?(drawSwapping?'shuffling':'draw-settled'):''}`} disabled={draw||!myPick||busy||dealing} onClick={()=>setSelected(ids=>ids.includes(p.id)?ids.filter(id=>id!==p.id):ids.length<TURNS[r!.turn].count?[...ids,p.id]:ids)}>
 <PortraitBackground p={p}/>{draw&&!drawSwapping&&<span className={'draft-result '+(first?'first':'second')}>{first?'선':'후'}<small>▼</small></span>}{bubble(p.id)&&<span className="draft-bubble">{bubble(p.id)}</span>}<Avatar p={p}/><strong>{p.name}</strong><RankBadge image={p.rankImage} rank={p.rank}/><span className="draft-evaluation">{p.evaluation}</span><span>{p.position}</span></button>}
 function roster(team:number){return <div className={`draft-roster ${team===1?'right':''}`}>{Array.from({length:5},(_,i)=>{const id=r!.teams[team][i],p=id?player(id):null;return <div className={`draft-slot ${p?'draft-slot-filled':''}`} key={id??`empty-${i}`} data-player={id}>{p&&<><PortraitBackground p={p}/><Avatar p={p}/><b>{p.name}</b><span className="draft-rank"><RankBadge image={p.rankImage} rank={p.rank}/></span><span className="draft-evaluation">{p.evaluation}</span>{bubble(id)&&<span className="draft-bubble">{bubble(id)}</span>}</>}</div>})}</div>}
 return <main className="draft-scene">
 <audio ref={musicRef} src="/leberch-meiousal-suspense-614346.mp3" loop preload="none" onPlaying={()=>setMusicPlaying(true)} onPause={()=>setMusicPlaying(false)}/>
 <button className="draft-music" onClick={toggleMusic} aria-label={musicPlaying?'배경음악 끄기':'배경음악 켜기'}>{musicPlaying?'♫ 음악 끄기':'♫ 음악 켜기'}</button>
 <div className="draft-heading"><h1>{watching&&<small>관전 중 · </small>}{title}</h1>{['SIDE','PICK','BAN'].includes(r.phase)?<><SmoothTimer deadline={r.deadline} duration={duration} offset={offset}/><strong className="draft-seconds">{seconds} 초</strong></>:<p>{r.phase==='DRAW'?'선후픽을 정하고 난 뒤 팀 선택을 이어갑니다.':r.phase==='WAITING'?'9명 이상 접속하면 자동으로 시작합니다.':'해당 챔피언은 해당 라운드 동안 밴이 금지됩니다.'}</p>}</div>
 {r.captains.map((id,i)=><div key={id} className={`draft-captain captain-${i} ${['SIDE','PICK'].includes(r.phase)&&(r.phase==='SIDE'?r.first:currentTeam(r))!==i?'dim':''}`}><div className="draft-captain-avatar"><Avatar p={player(id)}/>{r.phase!=='WAITING'&&!(drawSwapping)&&<b className={i===r.first?'first':'second'}>{i===r.first?'선':'후'}</b>}</div><div><div className="draft-captain-name"><strong>{player(id).name}</strong>{!['WAITING','DRAW','SIDE'].includes(r.phase)&&<em className={r.blue===i?'blue':'red'}>{r.blue===i?'블루':'레드'}</em>}</div><small>{player(id).tier}</small>{r.phase==='WAITING'&&<small>{isConnected(r,id,now)?'● 연결 완료':'… 연결 대기중'}</small>}</div></div>)}
 {r.phase==='WAITING'&&<div className="draft-waiting-members" aria-label="팀원 연결 상태">{r.players.filter(p=>!r.captains.includes(p.id)).map(p=>{const online=isConnected(r,p.id,now);return <div key={p.id} className={`draft-waiting-member ${online?'online':'offline'}`} title={`${p.name} · ${online?'연결 완료':'연결 대기중'}`} aria-label={`${p.name} · ${online?'연결 완료':'연결 대기중'}`}><span className="draft-waiting-portrait"><img src={p.background} alt={`${p.name} 디스코드 프로필`} onError={e=>{const img=e.currentTarget;if(!img.dataset.fallback){img.dataset.fallback='1';const index=/^\d+$/.test(p.discordId)?Number((BigInt(p.discordId)>>BigInt(22))%BigInt(6)):0;img.src=`https://cdn.discordapp.com/embed/avatars/${index}.png`}else{img.style.visibility='hidden'}}}/><i aria-hidden="true"/></span><strong className="draft-waiting-name">{p.name}</strong><small className="draft-waiting-status">{online?'연결 완료':'연결 대기중'}</small></div>})}</div>}
 {error&&<button className="draft-error" onClick={()=>setError('')}>{error} ×</button>}
 {r.phase==='DRAW'&&<div className="draft-draw">{r.captains.map((id,i)=>card(player(id),i,true))}</div>}
 {!['WAITING','DRAW'].includes(r.phase)&&<>{roster(0)}{roster(1)}</>}
 {mySide&&<div className="draft-center-modal"><h2>진영을 선택해주세요</h2><p>선택을 못 할 시 랜덤으로 배정됩니다</p><div className="draft-actions"><button className="blue" disabled={busy} onClick={()=>void send('SIDE',{side:'BLUE'})}>블루</button><button className="red" disabled={busy} onClick={()=>void send('SIDE',{side:'RED'})}>레드</button></div></div>}
 {r.phase==='PICK'&&<div className="draft-pick-area"><div className="draft-cards" ref={dealGrid}>{r.players.filter(p=>!r.captains.includes(p.id)).map((p,i)=><div key={p.id} data-player={p.id} className={`draft-deal-cell ${r.teams.flat().includes(p.id)?'draft-picked':''}`}>{card(p,i)}</div>)}</div><button className="draft-select" disabled={!myPick||busy||dealing||selected.length!==TURNS[r.turn].count} onClick={()=>setConfirm(true)}>{myPick?'선택하기':'상대 팀장 선택 중'}</button></div>}
 {confirm&&r.phase==='PICK'&&<div className="draft-center-modal draft-confirm"><h2>선택을 확정하시겠습니까?</h2><p>{selected.map(id=>player(id).name).join(', ')}</p><div className="draft-actions"><button onClick={()=>setConfirm(false)}>취소</button><button className="white" disabled={busy} onClick={()=>void send('PICK',{ids:selected})}>확정</button></div></div>}
 {r.phase==='BAN'&&<div className="draft-ban-panel">{captain<0?<p>{watching?'양 팀이 밴 금지 챔피언을 선택하고 있습니다.':'팀장과 채팅으로 밴 금지 챔피언을 정해주세요.'}</p>:r.banReady[captain]?<><h2>선택 완료</h2><p>{r.bans[captain]?.name} · {r.bans[captain]?.round}라운드</p><p>상대 팀의 선택을 기다리고 있습니다.</p></>:<><label htmlFor="champion">밴 금지 챔피언</label><div className="draft-combobox"><input id="champion" role="combobox" aria-expanded={options.length>0&&!choice} aria-controls="champion-options" aria-activedescendant={options.length?`champion-option-${highlight}`:undefined} autoComplete="off" value={query} onChange={e=>{setQuery(e.target.value);setChoice(null);setHighlight(0)}} onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setHighlight(h=>Math.min(h+1,options.length-1))}if(e.key==='ArrowUp'){e.preventDefault();setHighlight(h=>Math.max(0,h-1))}if(e.key==='Enter'&&options[highlight]){e.preventDefault();setChoice(options[highlight]);setQuery(options[highlight].name)}}}/>{!choice&&options.length>0&&<ul id="champion-options" role="listbox">{options.map((c,i)=><li id={`champion-option-${i}`} role="option" aria-selected={i===highlight} key={c.id} className={i===highlight?'active':''} onMouseDown={e=>{e.preventDefault();setChoice(c);setQuery(c.name)}}>{c.name.split(query.trim()).map((part,j)=><span key={j}>{j>0&&<mark>{query.trim()}</mark>}{part}</span>)}</li>)}</ul>}</div>{!list.length&&<button onClick={()=>void loadChampions()}>챔피언 목록 다시 불러오기</button>}<label htmlFor="round">라운드 선택</label><select id="round" value={round} onChange={e=>setRound(Number(e.target.value))}><option value={1}>1라운드</option><option value={2}>2라운드</option></select><button className="draft-select" disabled={busy||!list.some(c=>c.name===query)} onClick={()=>void send('BAN',{championId:list.find(c=>c.name===query)?.id,round})}>확정</button></>}</div>}
 {['REVEAL','DONE'].includes(r.phase)&&<div className="draft-bans">{r.bans.map((b,i)=><div key={i}>{b?<><img src={b.image} alt={b.name}/><strong>{b.name}</strong><span>[{b.round}라운드]</span></>:<><div className="draft-no-ban">—</div><strong>선택 없음</strong></>}</div>)}</div>}
 {r.phase==='DONE'&&<div className="draft-center-modal"><h2>팀 선택을 종료합니다</h2><p>{r.demoOwner?'팀 뽑기 테스트가 완료되었습니다.':'내전 트래커를 연결하고 내전을 시작해주세요'}</p><a className="draft-exit" href={r.returnUrl}>나가기</a></div>}
 {!['WAITING','DRAW','SIDE'].includes(r.phase)&&<form className="draft-chat" onSubmit={async e=>{e.preventDefault();if(!watching&&await send('CHAT',{text}))setText('')}}><div className="draft-chat-log"><small>{['BAN','REVEAL','DONE'].includes(r.phase)?'팀 채팅':'전체 채팅'}</small>{r.chat.map(c=><p key={c.id}><b>{c.name}</b> {c.text}</p>)}<div ref={chatBottom}/></div><input disabled={watching} aria-label="채팅 메시지" placeholder={watching?"관전 중에는 채팅할 수 없습니다":"메시지를 입력하세요"} maxLength={180} value={text} onChange={e=>setText(e.target.value)}/><button type="submit" disabled={watching||busy||!text.trim()} aria-label="보내기">↵</button></form>}
 {r.demoOwner&&<span className="draft-demo">연습 모드 · 실제 경기·보상에 반영되지 않습니다</span>}
 </main>;
}
