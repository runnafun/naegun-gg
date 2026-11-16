// 롤토카드 3D 이펙트 층: Effekseer(WebGL) 런타임으로 미리 만들어진 이펙트 파일을 보드 위에 재생한다.
// 런타임: EffekseerForWebGL 1.80.8 (MIT). 이펙트: Effekseer 공식 샘플(CC0).
// 좌표는 .scene 기준 논리 px (1280x834). 실패하면 ok=false 로 남고, 게임은 기존 2D 이펙트로 계속 동작한다.
const UNIT=22,PITCH=20*Math.PI/180,W=1280,H=834;
let runtime=null;
function loadRuntime(base){
  if(runtime)return runtime;
  runtime=new Promise((resolve,reject)=>{
    const boot=()=>window.effekseer.initRuntime(base+'effekseer.wasm',()=>resolve(window.effekseer),()=>reject(Error('effekseer.wasm 을 불러오지 못함')));
    if(window.effekseer)return boot();
    const s=document.createElement('script');s.src=base+'effekseer.min.js';s.onload=boot;s.onerror=()=>reject(Error('effekseer.min.js 를 불러오지 못함'));document.head.append(s);
  });
  runtime.catch(()=>{runtime=null;});
  return runtime;
}
export class Efk{
  constructor(scene,base='/lotocard/efk/'){
    this.scene=scene;this.base=base;this.ok=false;this.effects=new Map();this.live=[];this.movers=[];this.raf=0;this.last=0;this.k=1;
    this.cv=document.createElement('canvas');this.cv.className='efk-canvas';this.cv.setAttribute('aria-hidden','true');scene.append(this.cv);
    this.loop=this.loop.bind(this);
  }
  async init(scale=1){
    const opt={alpha:true,premultipliedAlpha:true,antialias:false,depth:true,powerPreference:'high-performance'};
    this.gl=this.cv.getContext('webgl2',opt)||this.cv.getContext('webgl',opt);if(!this.gl)throw Error('이 브라우저에서 WebGL 을 쓸 수 없음 (그래픽 가속 꺼짐?)');
    const efk=await loadRuntime(this.base);
    this.ctx=efk.createContext();if(!this.ctx)throw Error('Effekseer 컨텍스트 생성 실패');this.ctx.init(this.gl,{enablePremultipliedAlpha:true,instanceMaxCount:4000,squareMaxCount:8000});
    this.ctx.setRestorationOfStatesFlag?.(false);
    this.ctx.setProjectionOrthographic(W/UNIT,H/UNIT,1,400);
    this.ctx.setCameraLookAt(0,Math.sin(PITCH)*120,Math.cos(PITCH)*120,0,0,0,0,1,0);
    this.cv.addEventListener('webglcontextlost',e=>{e.preventDefault();this.ok=false;});
    this.resize(scale);this.ok=true;return this;
  }
  resize(scale=1){const k=Math.max(.75,Math.min(1.5,scale*(window.devicePixelRatio||1)));this.k=k;const w=Math.round(W*k),h=Math.round(H*k);if(this.cv.width!==w||this.cv.height!==h){this.cv.width=w;this.cv.height=h;}this.gl?.viewport(0,0,w,h);}
  destroy(){cancelAnimationFrame(this.raf);this.raf=0;this.ok=false;try{this.ctx?.stopAll();}catch{}this.live=[];this.movers=[];this.cv.remove();}
  // 화면 px → 이펙트 월드 좌표 (카메라를 향한 수직면 위)
  world(x,y){return[(x-W/2)/UNIT,(H/2-y)/(UNIT*Math.cos(PITCH)),0];}
  load(name){
    let e=this.effects.get(name);if(e)return e;
    e={ready:false,failed:false,fx:null,wait:[]};this.effects.set(name,e);
    e.fx=this.ctx.loadEffect(this.base+'fx/'+name,1,()=>{e.ready=true;e.wait.splice(0).forEach(f=>f());},()=>{e.failed=true;e.wait.length=0;});
    return e;
  }
  preload(names){if(this.ok)for(const n of new Set(names))this.load(n);}
  // name 이펙트를 rect(카드) 위치에 재생. anchor: 'center' | 'base'(카드 아래쪽, 바닥에서 솟는 이펙트용)
  play(name,rect,{scale=1,anchor='center',dx=0,dy=0,tint=null,speed=1,skip=0,rot=0,life=2600}={}){
    if(!this.ok||!rect)return false;const e=this.load(name);if(e.failed)return false;
    const go=()=>{if(!this.ok)return;
      const[x,y,z]=this.world(rect.x+dx,rect.y+dy+(anchor==='base'?rect.h*.36:0));
      const h=this.ctx.play(e.fx,x,y,z);if(!h)return;
      if(scale!==1)h.setScale(scale,scale,scale);if(rot)h.setRotation(0,0,rot);if(speed!==1)h.setSpeed(speed);
      if(tint)h.setAllColor(tint[0],tint[1],tint[2],255);if(skip)h.setFrame?.(skip);
      h._end=performance.now()+life;this.live.push(h);this.wake();};
    if(e.ready)go();else e.wait.push(go);
    return true;
  }
  // 날아가는 이펙트: from → to 로 dur(ms) 동안 이동시키고 도착하면 끈 뒤 onHit 호출. arc 는 포물선 높이(px)
  travel(name,from,to,dur,{scale=1,tint=null,arc=0,onHit=null}={}){
    const e=this.ok?this.load(name):null;
    if(!e||e.failed){setTimeout(()=>onHit?.(),dur);return false;}
    const go=()=>{if(!this.ok){onHit?.();return;}
      const[x,y,z]=this.world(from.x,from.y),h=this.ctx.play(e.fx,x,y,z);if(!h){onHit?.();return;}
      if(scale!==1)h.setScale(scale,scale,scale);if(tint)h.setAllColor(tint[0],tint[1],tint[2],255);
      h._end=performance.now()+dur+400;this.live.push(h);this.movers.push({h,t0:performance.now(),dur,from,to,arc,onHit});this.wake();};
    if(e.ready)go();else e.wait.push(go);
    return true;
  }
  wake(){if(!this.raf){this.last=performance.now();this.raf=requestAnimationFrame(this.loop);}}
  loop(now){
    const gl=this.gl,d=Math.min(4,(now-this.last)/1000*60);this.last=now;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.cv.width,this.cv.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    if(!this.ok){this.raf=0;return;}
    for(let i=this.movers.length-1;i>=0;i--){const m=this.movers[i],p=Math.min(1,(now-m.t0)/m.dur),x=m.from.x+(m.to.x-m.from.x)*p,y=m.from.y+(m.to.y-m.from.y)*p-m.arc*4*p*(1-p),w=this.world(x,y);
      m.h.setLocation(w[0],w[1],w[2]);if(p>=1){this.movers.splice(i,1);m.h.stop();try{m.onHit?.();}catch(err){console.error(err);}}}
    try{this.ctx.update(d);this.ctx.draw();}catch(err){console.error(err);this.ok=false;this.raf=0;this.error=String(err?.message||err);return;}
    // 반복 재생형 샘플이 화면에 남지 않도록 수명이 지나면 새 입자 생성을 멈추고, 조금 뒤 완전히 끈다
    for(const h of this.live){if(now>h._end+700)h.stop();else if(now>h._end&&!h._fading){h._fading=true;h.stopRoot?.();}}
    this.live=this.live.filter(h=>h.exists);
    this.raf=this.live.length||this.movers.length?requestAnimationFrame(this.loop):0;
    if(!this.raf){gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);}
  }
}
