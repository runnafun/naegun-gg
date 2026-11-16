import {NextRequest} from 'next/server';
import {getSession} from '@/app/lib/auth';
import {load} from '@/app/lib/draft/server';
import {prisma} from '@/app/lib/prisma';
import {getDiscordAvatarUrl} from '@/app/lib/discord';
export async function GET(req:NextRequest,{params}:{params:Promise<{code:string}>}){
 const session=await getSession();if(!session)return new Response(null,{status:401});
 try{
  const r=await load((await params).code);if(r.demoOwner&&!r.players.some(p=>p.id===session.userId))return new Response(null,{status:403});
  const p=r.players.find(p=>p.id===req.nextUrl.searchParams.get('player'));if(!p)return new Response(null,{status:404});
  const icon=req.nextUrl.searchParams.get('kind')==='icon';let url=p.avatar;
  if(!icon){
   const d=p.discordId?await prisma.discordAccount.findUnique({where:{discordUserId:p.discordId}}):null;
   const index=p.discordId?Number((BigInt(p.discordId)>>BigInt(22))%BigInt(6)):r.players.indexOf(p)%6;
   url=d?getDiscordAvatarUrl(d)?.replace('size=128','size=512')||`https://cdn.discordapp.com/embed/avatars/${index}.png`:`https://cdn.discordapp.com/embed/avatars/${index}.png`;
  }
  const u=new URL(url);if(u.protocol!=='https:'||!['cdn.discordapp.com','ddragon.leagueoflegends.com'].includes(u.hostname))return new Response(null,{status:400});
  const response=await fetch(u,{next:{revalidate:3600},signal:AbortSignal.timeout(7000),redirect:'error'});
  if(!response.ok)return icon?Response.redirect(new URL('/images/draft-default-profile.png',req.url)):new Response(null,{status:502});
  const type=response.headers.get('content-type')||'';if(!/^image\/(png|gif|jpeg|webp)/.test(type))return new Response(null,{status:502});
  const bytes=await response.arrayBuffer();if(bytes.byteLength>4*1024*1024)return new Response(null,{status:502});
  return new Response(bytes,{headers:{'Content-Type':type,'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff'}});
 }catch{return new Response(null,{status:502})}
}
