// Public lookup data only. Share pending work; never cache errors or rendered user headers.
const entries=new Map<string,{until:number;value?:unknown;pending?:Promise<unknown>}>();
export async function coalesce<T>(key:string,ttl:number,loader:()=>Promise<T>):Promise<T>{
 const hit=entries.get(key);
 if(hit?.pending)return hit.pending as Promise<T>;
 if(hit&&hit.until>Date.now())return hit.value as T;
 if(entries.size>=100)for(const [k,v] of entries){if(!v.pending){entries.delete(k);break}}
 const entry:{until:number;value?:unknown;pending?:Promise<T>}={until:0};
 const pending=Promise.resolve().then(loader).then(value=>{entry.value=value;entry.until=Date.now()+ttl;entry.pending=undefined;return value},error=>{if(entries.get(key)===entry)entries.delete(key);throw error});
 entry.pending=pending;entries.set(key,entry);return pending;
}
