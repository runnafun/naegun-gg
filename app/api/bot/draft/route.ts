import {NextRequest,NextResponse} from 'next/server';
import {isValidBotRequest} from '@/app/lib/bot-auth';
import {draftResult} from '@/app/lib/draft/result';
import {create,load,start} from '@/app/lib/draft/server';
export async function POST(req:NextRequest){
 if(!isValidBotRequest(req))return NextResponse.json({error:'UNAUTHORIZED'},{status:401});
 try{const b=await req.json();if(b.action==='START')return NextResponse.json(await start(String(b.code)));
 if(b.action==='STATUS'){const r=await draftResult(String(b.code));if(!r)throw Error('팀 뽑기 방이 없습니다.');return NextResponse.json({ok:true,...r})}
 if(!['CREATE','DEMO'].includes(b.action))throw Error('INVALID_ACTION');
 if(b.action==='DEMO'&&!/^\d{15,22}$/.test(String(b.discordId)))throw Error('Discord 계정 필요');
 const r=await create(String(b.code??''),b.action==='DEMO'?String(b.discordId):undefined,String(b.returnUrl??''));
 return NextResponse.json({ok:true,code:r.code,url:`/team-draft/${r.code}`,phase:r.phase});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'처리 실패'},{status:409})}
}
