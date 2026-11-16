import type {Ban} from './engine';
let cached:{expires:number;data:Omit<Ban,'round'>[]}|undefined;
let pending:Promise<Omit<Ban,'round'>[]>|undefined;
export async function champions(){
 if(cached&&cached.expires>Date.now())return cached.data;
 if(pending)return pending;
 pending=(async()=>{
  const versions=await fetch('https://ddragon.leagueoflegends.com/api/versions.json',{signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)throw Error('챔피언 목록 로딩 실패');return r.json()}) as string[];
  const v=versions[0];if(!/^\d+\.\d+\.\d+$/.test(v))throw Error('챔피언 버전 오류');
  const json=await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/ko_KR/champion.json`,{signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)throw Error('챔피언 목록 로딩 실패');return r.json()}) as {data:Record<string,{id:string;name:string}>};
  const data=Object.values(json.data).map(c=>({id:c.id,name:c.name,image:`https://ddragon.leagueoflegends.com/cdn/${v}/img/champion/${c.id}.png`}));
  cached={expires:Date.now()+86400000,data};return data;
 })();try{return await pending}catch(e){if(cached)return cached.data;throw e}finally{pending=undefined}
}
