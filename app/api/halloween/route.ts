import {NextResponse} from 'next/server';
import {getSession} from '@/app/lib/auth';
import {halloweenState,buyHalloweenItem,openHalloweenBox,equipHalloweenRank} from '@/app/lib/halloween/server';
export const dynamic='force-dynamic';
export async function GET(){try{const session=await getSession();return NextResponse.json(await halloweenState(session?.userId),{headers:{'Cache-Control':'no-store'}})}catch(e){console.error('HALLOWEEN_STATE',e);return NextResponse.json({error:'이벤트 정보를 불러오지 못했습니다.'},{status:500})}}
export async function POST(req:Request){
 const origin=req.headers.get('origin');
 if(origin){let valid=false;try{valid=new URL(origin).host===new URL(req.url).host||(!!process.env.APP_URL&&new URL(origin).origin===new URL(process.env.APP_URL).origin)}catch{}if(!valid)return NextResponse.json({error:'잘못된 요청 출처입니다.'},{status:403});}
 const session=await getSession();if(!session)return NextResponse.json({error:'로그인이 필요합니다.'},{status:401});
 try{const b=await req.json();
  if(b.action==='BUY'&&typeof b.sku==='string'&&typeof b.requestId==='string')return NextResponse.json(await buyHalloweenItem(session.userId,b.sku,b.requestId));
  if(b.action==='OPEN'&&typeof b.itemId==='string')return NextResponse.json(await openHalloweenBox(session.userId,b.itemId));
  if(b.action==='RANK_EQUIP'&&(typeof b.itemId==='string'||b.itemId===null))return NextResponse.json(await equipHalloweenRank(session.userId,b.itemId));
  return NextResponse.json({error:'잘못된 요청입니다.'},{status:400});
 }catch(e){console.warn('HALLOWEEN_ACTION',e);return NextResponse.json({error:e instanceof Error?e.message:'처리에 실패했습니다.'},{status:409})}
}
