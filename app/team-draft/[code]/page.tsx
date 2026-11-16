import {redirect} from 'next/navigation';
import {getSession} from '@/app/lib/auth';
import Header from '@/app/components/Header';
import DraftClient from './DraftClient';
export const dynamic='force-dynamic';
export const metadata={title:'팀 뽑기 | 내전.GG',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{code:string}>}){const {code}=await params;const session=await getSession();if(!session)redirect(`/api/auth/discord?next=${encodeURIComponent('/team-draft/'+code)}`);return <><Header/><DraftClient code={code}/></>}
