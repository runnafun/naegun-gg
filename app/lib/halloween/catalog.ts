export const EVENT_ID='halloween-2026';
export const EVENT_START='2026-10-27T00:00:00+09:00';
export const EVENT_END='2026-11-11T00:00:00+09:00';
export function eventActive(now=Date.now()){return now>=Date.parse(EVENT_START)&&now<Date.parse(EVENT_END)}
export const HALLOWEEN_FRAMES=[['frame-20','꼬마유령 사탕파티'],['frame-21','달빛 유령성'],['frame-22','마녀냥의 초대'],['frame-23','호박냥 장난무대']] as const;
export type EventProduct={sku:string;name:string;price:number;image:string;group:'선착순 상품'|'테두리 아이템'|'일반 아이템';stock?:number;unique?:boolean};
export const EVENT_PRODUCTS:EventProduct[]=[
 {sku:'gift-starbucks',name:'스타벅스 오천원권',price:20,image:'/halloween/starbuks.webp',group:'선착순 상품',stock:2,unique:true},
 {sku:'gift-culture',name:'컬쳐랜드 1만원권',price:30,image:'/halloween/cultureland.webp',group:'선착순 상품',stock:1,unique:true},
 {sku:'gift-mega',name:'메가커피 아메리카노',price:15,image:'/halloween/mega.webp',group:'선착순 상품',stock:5,unique:true},
 ...HALLOWEEN_FRAMES.map(([sku,name])=>({sku,name,price:10,image:`/halloween/profile_${sku.split('-')[1]}.webp`,group:'테두리 아이템' as const,unique:true})),
 {sku:'rank-shield',name:'랭크 보호막',price:10,image:'/shop-assets/items/defance_icon.webp',group:'일반 아이템'},
 {sku:'rank-double',name:'랭크 2배 티켓',price:10,image:'/shop-assets/items/double_icon.webp',group:'일반 아이템'},
 {sku:'halloween-rank',name:'할로윈 랭크 아이콘',price:30,image:'/halloween/HS_RANK.webp',group:'일반 아이템',unique:true},
];
export function pumpkinAmount(draw:number){if(!Number.isInteger(draw)||draw<0||draw>=100)throw Error('INVALID_DRAW');return draw<50?1:draw<80?2:3}
export function rankArtwork(rank:string,halloween=false){const r=/^[FEDCBAS]$/.test(rank)?rank:'F';return halloween?`/halloween/H${r}_RANK.webp`:`/images/${r}_RANK.png`}
