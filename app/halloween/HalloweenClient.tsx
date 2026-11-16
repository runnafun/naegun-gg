'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {EVENT_PRODUCTS,type EventProduct} from '@/app/lib/halloween/catalog';
type State={loggedIn:boolean;active:boolean;pumpkins:number;stocks:{sku:string;remaining:number;total:number}[];items:{id:string;sku:string;status:string}[];claims:{id:string;sku:string;status:string}[]};
export default function HalloweenClient(){
 const [data,setData]=useState<State|null>(null),[busy,setBusy]=useState(''),[notice,setNotice]=useState(''),[confirm,setConfirm]=useState<EventProduct|null>(null),[opened,setOpened]=useState<number|null>(null);
 const lock=useRef(false),purchase=useRef<{sku:string;id:string}|null>(null);
 const load=useCallback(async()=>{try{const r=await fetch('/api/halloween',{cache:'no-store'});const v=await r.json();if(!r.ok)throw Error(v.error);setData(v)}catch(e){setNotice(e instanceof Error?e.message:'정보를 불러오지 못했습니다.')}},[]);
 useEffect(()=>{void load();const refresh=()=>{if(!document.hidden)void load()};window.addEventListener('focus',refresh);window.addEventListener('naegun-shop-updated',refresh);return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('naegun-shop-updated',refresh)}},[load]);
 async function action(body:Record<string,string>){
  if(lock.current)return;lock.current=true;setBusy(body.sku??body.itemId);setNotice('');
  try{const r=await fetch('/api/halloween',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const v=await r.json();if(!r.ok){purchase.current=null;throw Error(v.error)}
   if(body.action==='OPEN')setOpened(v.pumpkins);else {setConfirm(null);purchase.current=null;setNotice(v.pending?'교환이 접수되었습니다. 운영자가 상품을 지급합니다.':'교환 완료! 보관함에서 사용하거나 장착하세요.');}
   await load();window.dispatchEvent(new Event('naegun-shop-updated'));
  }catch(e){setNotice(e instanceof Error?e.message:'요청에 실패했습니다. 다시 시도해주세요.')}finally{lock.current=false;setBusy('')}
 }
 const box=data?.items.find(i=>i.sku==='halloween-box');
 const owned=(sku:string)=>data?.items.some(i=>i.sku===sku)||data?.claims.some(c=>c.sku===sku);
 function start(p:EventProduct){if(!data?.loggedIn){location.href='/api/auth/discord?next=/halloween';return}setConfirm(p);purchase.current={sku:p.sku,id:crypto.randomUUID()}}
 return <main className="h-event">
  <div className="h-background" aria-hidden="true"/>
  <div className="h-content">
   <img className="h-title" src="/halloween/event_title.webp" alt="내전.GG 호박을 모아라!" fetchPriority="high"/>
   <div className="h-period">2026.10.27 — 11.10 · 랭크 내전 완료 시 할로윈 박스 1개</div>
   {notice&&<p className="h-notice" role="status">{notice}</p>}
   {data&&!data.active&&<p className="h-notice">이벤트 교환이 종료되었습니다. 보유한 상품은 보관함에서 계속 사용할 수 있습니다.</p>}
   {(['선착순 상품','테두리 아이템','일반 아이템'] as const).map(group=><section className="h-section" key={group}><h2>{group}</h2><div className={`h-grid ${group==='테두리 아이템'?'h-grid-four':''}`}>
    {EVENT_PRODUCTS.filter(p=>p.group===group).map(p=>{const stock=data?.stocks.find(s=>s.sku===p.sku);const has=p.unique&&owned(p.sku),sold=stock?.remaining===0;return <article className="h-product" key={p.sku}><h3>{p.name}</h3>{p.stock!==undefined&&<span className="h-stock">남은 수량 {stock?`${stock.remaining} / ${stock.total}`:'확인 중'}</span>}
     {p.sku==='halloween-rank'?<div className="h-rank-preview">{['S','C','F'].map(r=><img key={r} src={`/halloween/H${r}_RANK.webp`} alt={`${r} 랭크`}/>)}</div>:<img className={`h-product-image ${group==='테두리 아이템'?'h-frame':''}`} src={p.image} alt="" loading="lazy"/>}
     <strong className="h-price">{p.price}<img src="/halloween/pumkin_icon.webp" alt="호박"/></strong>
     <button disabled={!data||!!busy||!data.active||!!has||sold} onClick={()=>start(p)}>{has?'보유 / 교환 완료':sold?'품절':'구매하기'}</button>
    </article>})}
   </div></section>)}
   <section className="h-box-area"><img src="/halloween/pumkin_box.webp" alt="할로윈 박스"/><div><h2>나의 할로윈 박스</h2><p>보유 {data?.items.filter(i=>i.sku==='halloween-box').length??0}개</p><p>호박 1개 50% · 2개 30% · 3개 20%</p><button disabled={!box||!!busy} onClick={()=>box&&void action({action:'OPEN',itemId:box.id})}>{busy===box?.id?'열고 있어요…':'박스 열기'}</button></div></section>
   {!!data?.claims.filter(c=>c.sku.startsWith('gift-')).length&&<section className="h-claims"><h2>나의 선착순 상품 교환 내역</h2>{data.claims.filter(c=>c.sku.startsWith('gift-')).map(c=><p key={c.id}>{EVENT_PRODUCTS.find(p=>p.sku===c.sku)?.name} · {c.status==='PENDING'?'운영자 지급 대기':'지급 완료'}</p>)}</section>}
   <p className="h-rules">선착순 상품은 종류별 1인 1회 교환할 수 있습니다. 박스는 정상 정산된 랭크 내전 BO3마다 1개 지급됩니다.<br/>테두리와 랭크 아이콘은 영구 소유하며 보관함에서 장착할 수 있습니다.</p>
  </div>
  <aside className="h-balance" aria-label={`보유 호박 ${data?.pumpkins??0}개`}><img className="h-boxover" src="/halloween/boxover-v2.png" alt=""/><span className="h-balance-copy"><span className="h-balance-label">보유호박 개수 :</span><b className="h-balance-count">{data?data.pumpkins:'—'}</b><span className="h-balance-unit">개</span></span><img className="h-pumpkin" src="/halloween/pumkin_icon.webp" alt=""/></aside>
  {(confirm||opened!==null)&&<div className="h-modal-overlay" onClick={()=>{if(!busy){setConfirm(null);setOpened(null)}}}><section className="h-modal" role="dialog" aria-modal="true" aria-label={confirm?'상품 교환 확인':'박스 열기 결과'} onClick={e=>e.stopPropagation()}>
   {confirm?<><h2>{confirm.name}</h2><img src={confirm.image} alt=""/><p>호박 {confirm.price}개로 교환할까요?</p>{confirm.stock!==undefined&&<p>상품은 운영자가 확인 후 직접 지급합니다.</p>}<button disabled={!!busy} onClick={()=>{const id=purchase.current?.id??crypto.randomUUID();purchase.current={sku:confirm.sku,id};void action({action:'BUY',sku:confirm.sku,requestId:id})}}>{busy?'교환 중…':'교환하기'}</button><button disabled={!!busy} onClick={()=>setConfirm(null)}>취소</button></>:<><img className="h-opened" src="/halloween/pumkin_icon.webp" alt=""/><h2>호박 {opened}개 획득!</h2><button onClick={()=>setOpened(null)}>확인</button></>}
   {notice&&<p role="status">{notice}</p>}
  </section></div>}
 </main>
}
