import Header from '@/app/components/Header';
import HalloweenClient from './HalloweenClient';
import './halloween.css';
export const metadata={title:'호박을 모아라! | 내전.GG',description:'랭크 내전으로 할로윈 박스를 모으고 한정판 테두리를 만나보세요.'};
export default function Page(){return <><Header active="halloween"/><HalloweenClient/></>}
