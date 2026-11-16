import {champions} from '@/app/lib/draft/champions';
export async function GET(){try{return Response.json(await champions(),{headers:{'Cache-Control':'public, max-age=3600'}})}catch{return Response.json({error:'챔피언 목록 로딩 실패. 다시 시도해주세요.'},{status:503})}}
