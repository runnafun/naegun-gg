"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {useParams} from "next/navigation";
type Side="A"|"B";
type Preview={revision:string;players:{id:string;team:Side;name:string}[]};
const label={A:"블루",B:"레드"};
export default function ManualResult(){
 const {code}=useParams<{code:string}>(),url="/api/admin/scrims/"+encodeURIComponent(code)+"/settlement";
 const [data,setData]=useState<Preview|null>(null),[winner,choose]=useState<Side|null>(null),[busy,lock]=useState(false),[message,msg]=useState("");
 useEffect(()=>{let active=true;setData(null);choose(null);msg("명단 조회 중…");
 (async()=>{const r=await fetch(url+"?mode=manual",{cache:"no-store"}),j=await r.json();if(!r.ok)throw Error(j.error);
 if(active){setData(j);msg("");}})().catch(e=>{if(active)msg(e.message);});return()=>{active=false;};},[url]);
 async function submit(){if(!data||!winner||busy||!window.confirm(code+" · "+label[winner]+" 승리로 10명 전체를 정산할까요?"))return;
 lock(true);try{const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"manual",confirm:true,winner,revision:data.revision})});
 const j=await r.json();if(!r.ok)throw Error(j.error);setData(null);msg(label[winner]+" 승리 · 10명 정산 완료");}
 catch(e){msg(e instanceof Error?e.message:"응답을 확인하지 못했습니다. 새로고침해서 정산 여부를 확인하세요.");}finally{lock(false);}}
 return <main style={{maxWidth:820,margin:"32px auto",padding:20}}><Link href={"/admin/scrims/"+encodeURIComponent(code)}>← 내전 관리</Link>
 <h1>{code} · 승패 수동 정산</h1><p>승리 팀을 고르면 상대 팀은 패배로 기록됩니다. 세트 기록이나 MVP·ACE는 생성하지 않습니다.</p>
 {data&&<><fieldset disabled={busy}><legend>승리 팀 선택</legend><div style={{display:"flex",flexWrap:"wrap",gap:20}}>
 {(["A","B"] as const).map(t=><label key={t} style={{flex:"1 1 200px",padding:16,border:"2px solid "+(t==="A"?"#5797ff":"#ea6969"),cursor:"pointer"}}>
 <input type="radio" name="winner" checked={winner===t} onChange={()=>choose(t)}/> <b>{label[t]} 승리</b>
 <ul>{data.players.filter(p=>p.team===t).map(p=><li key={p.id}>{p.name}</li>)}</ul></label>)}</div></fieldset>
 <p>개인별로 보상을 이미 지급한 경기는 중복 지급에 주의하세요.</p>
 <button disabled={!winner||busy} onClick={submit}>{busy?"정산 중…":winner?label[winner]+" 승리 · 10명 정산 확정":"승리 팀을 선택하세요"}</button></>}
 <p role="status">{message}</p></main>;
}
