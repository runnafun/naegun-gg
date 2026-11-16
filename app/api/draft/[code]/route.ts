import {NextRequest,NextResponse} from 'next/server';
import {getSession} from '@/app/lib/auth';
import {state,mutate} from '@/app/lib/draft/server';
export const dynamic='force-dynamic';
function sameOrigin(req:NextRequest){try{return new URL(req.headers.get('origin')??'').host===req.headers.get('host')}catch{return false}}
type C={params:Promise<{code:string}>};
function error(e:unknown){return NextResponse.json({error:e instanceof Error?e.message:'처리 실패'},{status:409})}
export async function GET(req:NextRequest,c:C){const s=await getSession();if(!s)return NextResponse.json({error:'LOGIN_REQUIRED'},{status:401});try{return NextResponse.json(await state((await c.params).code,s.userId),{headers:{'Cache-Control':'no-store'}})}catch(e){return error(e)}}
export async function POST(req:NextRequest,c:C){const s=await getSession();if(!s)return NextResponse.json({error:'LOGIN_REQUIRED'},{status:401});if(!sameOrigin(req))return NextResponse.json({error:'ORIGIN'},{status:403});try{const text=await req.text();if(text.length>2048)throw Error('요청이 너무 큽니다.');const b=JSON.parse(text);if(!['HEARTBEAT','SIDE','PICK','BAN','CHAT'].includes(b.action))throw Error('잘못된 요청');return NextResponse.json(await mutate((await c.params).code,s.userId,b))}catch(e){return error(e)}}
