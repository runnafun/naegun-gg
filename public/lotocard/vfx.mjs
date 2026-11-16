// 롤토카드 전투 이펙트 엔진 (Canvas 2D, 가산 합성). 이미지 파일 없이 코드로만 그린다.
// 좌표는 전부 .scene 기준 논리 px (1280x834). rect = {x,y(중심),w,h}.
const TAU=Math.PI*2;
const rnd=(a=1,b)=>b===undefined?Math.random()*a:a+Math.random()*(b-a);
const lerp=(a,b,t)=>a+(b-a)*t,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const eOut=t=>1-(1-t)**3,eIn=t=>t*t,eIO=t=>t<.5?4*t*t*t:1-(-2*t+2)**3/2;
const rgba=(c,a=1)=>`rgba(${c[0]},${c[1]},${c[2]},${clamp(a)})`;
const WHITE=[255,255,255];
// 팔레트: [주색, 보조색]
export const PAL={
  fire:[[255,110,30],[255,205,90]],ice:[[110,200,255],[215,245,255]],light:[[255,225,130],[255,252,220]],
  volt:[[185,140,255],[238,225,255]],shadow:[[190,35,60],[70,10,25]],nature:[[70,245,170],[200,255,230]],
  blood:[[235,40,55],[255,150,140]],steel:[[200,215,235],[255,255,255]],sand:[[240,195,80],[255,238,185]],
  arcane:[[105,160,255],[255,238,160]],fae:[[225,125,255],[255,212,255]],wind:[[140,238,215],[232,255,248]],
  rock:[[200,145,90],[245,212,160]],star:[[125,120,255],[228,220,255]],spirit:[[55,228,160],[195,255,228]],
  gem:[[150,218,255],[255,190,238]],dark:[[150,75,230],[80,30,120]],heal:[[90,240,130],[215,255,205]],
  shield:[[90,170,255],[205,232,255]],gold:[[255,200,70],[255,244,190]],white:[[230,240,255],[255,255,255]],
};
export class Vfx{
  constructor(scene){
    this.scene=scene;this.cv=document.createElement('canvas');this.cv.className='vfx-canvas';this.cv.setAttribute('aria-hidden','true');
    scene.append(this.cv);this.ctx=this.cv.getContext('2d');this.ps=[];this.objs=[];this.timers=[];this.sprites=new Map();
    this.raf=0;this.last=0;this.W=1280;this.H=834;this.k=1;
    this.lite=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.loop=this.loop.bind(this);this.resize();
  }
  resize(scale=1){
    const k=clamp(scale*(window.devicePixelRatio||1),.75,1.5);this.k=k;
    const w=Math.round(this.W*k),h=Math.round(this.H*k);if(this.cv.width!==w||this.cv.height!==h){this.cv.width=w;this.cv.height=h;}
  }
  destroy(){cancelAnimationFrame(this.raf);this.raf=0;this.ps=[];this.objs=[];this.timers=[];this.cv.remove();}
  // ── 루프 ──
  wake(){if(!this.raf){this.last=performance.now();this.raf=requestAnimationFrame(this.loop);}}
  loop(now){
    const dt=Math.min(.05,(now-this.last)/1000);this.last=now;const c=this.ctx;
    for(let i=this.timers.length-1;i>=0;i--){const t=this.timers[i];t.t-=dt*1000;if(t.t<=0){this.timers.splice(i,1);try{t.fn();}catch(e){console.error(e);}}}
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,this.cv.width,this.cv.height);c.setTransform(this.k,0,0,this.k,0,0);
    c.globalCompositeOperation='lighter';
    for(let i=this.objs.length-1;i>=0;i--){const o=this.objs[i];o.age+=dt*1000;const p=clamp(o.age/o.dur);c.globalAlpha=1;c.globalCompositeOperation=o.solid?'source-over':'lighter';try{o.draw(c,p,o.age,dt);}catch(e){console.error(e);o.age=o.dur;}if(o.age>=o.dur){this.objs.splice(i,1);o.end?.();}}
    const ps=this.ps;let n=0;
    for(let i=0;i<ps.length;i++){const q=ps[i];q.age+=dt;if(q.age>=q.life)continue;
      const d=Math.pow(q.drag,dt*60);q.vx*=d;q.vy=q.vy*d+q.g*dt;q.x+=q.vx*dt;q.y+=q.vy*dt;q.rot+=q.spin*dt;this.drawP(c,q);ps[n++]=q;}
    ps.length=n;c.globalAlpha=1;c.globalCompositeOperation='source-over';
    if(n||this.objs.length||this.timers.length)this.raf=requestAnimationFrame(this.loop);else{this.raf=0;}
  }
  at(ms,fn){this.timers.push({t:ms,fn});this.wake();}
  add(dur,draw,opt={}){const o={age:0,dur,draw,...opt};this.objs.push(o);this.wake();return o;}
  // ── 파티클 ──
  sprite(c){const key=c[0]+','+c[1]+','+c[2];let s=this.sprites.get(key);if(!s){s=document.createElement('canvas');s.width=s.height=64;const x=s.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,rgba(c,1));g.addColorStop(.22,rgba(c,.62));g.addColorStop(.55,rgba(c,.16));g.addColorStop(1,rgba(c,0));x.fillStyle=g;x.fillRect(0,0,64,64);this.sprites.set(key,s);}return s;}
  glow(c,x,y,r,col,a=1){if(a<=.003||r<=.2)return;c.globalAlpha=clamp(a);c.drawImage(this.sprite(col),x-r,y-r,r*2,r*2);}
  p(o){if(this.ps.length>(this.lite?260:900))return;this.ps.push({x:0,y:0,vx:0,vy:0,g:0,drag:.94,life:.5,age:0,s:6,s2:0,col:WHITE,a:1,type:'glow',rot:rnd(TAU),spin:0,pow:1.4,...o});this.wake();}
  drawP(c,q){
    const t=q.age/q.life,a=q.a*Math.pow(1-t,q.pow),s=lerp(q.s,q.s2,t);
    if(q.type==='glow'){c.globalCompositeOperation='lighter';this.glow(c,q.x,q.y,s,q.col,a);if(q.core)this.glow(c,q.x,q.y,s*.42,WHITE,a);}
    else if(q.type==='spark'){c.globalCompositeOperation='lighter';const sp=Math.hypot(q.vx,q.vy)||1,l=Math.min(q.len||22,sp*.05)+3;c.globalAlpha=clamp(a);c.strokeStyle=rgba(q.col,1);c.lineWidth=Math.max(.6,s);c.lineCap='round';c.beginPath();c.moveTo(q.x,q.y);c.lineTo(q.x-q.vx/sp*l,q.y-q.vy/sp*l);c.stroke();}
    else if(q.type==='star'){c.globalCompositeOperation='lighter';this.star(c,q.x,q.y,s*(.6+.4*Math.sin(q.age*18+q.rot)),q.col,a);}
    else{c.globalCompositeOperation=q.type==='debris'?'source-over':'lighter';c.globalAlpha=clamp(a);c.fillStyle=rgba(q.col,1);c.save();c.translate(q.x,q.y);c.rotate(q.rot);c.beginPath();c.moveTo(-s,-s*.35);c.lineTo(s*.9,-s*.6);c.lineTo(s*.35,s*.75);c.closePath();c.fill();c.restore();}
  }
  star(c,x,y,r,col,a=1){if(a<=.003)return;c.save();c.translate(x,y);c.globalAlpha=clamp(a);const s=this.sprite(col);c.drawImage(s,-r,-r*.16,r*2,r*.32);c.drawImage(s,-r*.16,-r,r*.32,r*2);c.globalAlpha=clamp(a*.9);c.drawImage(this.sprite(WHITE),-r*.3,-r*.3,r*.6,r*.6);c.restore();}
  burst(x,y,pal,{n=14,speed=260,type='spark',s=1.6,life=.4,g=0,spread=TAU,dir=0,col,len}={}){
    if(this.lite)n=Math.ceil(n/2);
    for(let i=0;i<n;i++){const a=dir+rnd(-spread/2,spread/2),v=speed*rnd(.35,1);this.p({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,g,type,s:s*rnd(.7,1.3),s2:type==='glow'?0:s*.4,life:life*rnd(.6,1.2),col:col||(Math.random()<.5?pal[0]:pal[1]),len,spin:rnd(-9,9)});}
  }
  // 어두운 파편 (참고 영상의 검은 조각)
  debris(x,y,{n=10,speed=240,up=120}={}){for(let i=0;i<n;i++){const a=rnd(TAU),v=speed*rnd(.4,1);this.p({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v*.6-up,g:520,type:'debris',s:rnd(2,5),s2:1,life:rnd(.45,.85),col:[rnd(14,34)|0,rnd(14,30)|0,rnd(16,36)|0],spin:rnd(-12,12),drag:.97,pow:.6});}}
  // ── 번개 ──
  jag(ax,ay,bx,by,dev,depth=4){let pts=[[ax,ay],[bx,by]];for(let d=0;d<depth;d++){const out=[pts[0]];for(let i=1;i<pts.length;i++){const[a0,a1]=pts[i-1],[b0,b1]=pts[i],len=Math.hypot(b0-a0,b1-a1)||1,nx=-(b1-a1)/len,ny=(b0-a0)/len,o=rnd(-dev,dev);out.push([(a0+b0)/2+nx*o,(a1+b1)/2+ny*o],pts[i]);}pts=out;dev*=.55;}return pts;}
  path(c,pts,pal,a=1,w=1.6){
    c.lineJoin='round';c.lineCap='round';c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    c.globalAlpha=clamp(a*.2);c.strokeStyle=rgba(pal[0],1);c.lineWidth=w*7;c.stroke();
    c.globalAlpha=clamp(a*.55);c.lineWidth=w*2.8;c.stroke();
    c.globalAlpha=clamp(a);c.strokeStyle=rgba(pal[1],1);c.lineWidth=w*1.3;c.stroke();
    c.strokeStyle='#fff';c.lineWidth=w*.6;c.stroke();
  }
  // ── 충돌 ──
  impact(at,pal,{power=1,dark=false,ring=true}={}){
    const{x,y}=at;
    this.add(170+power*40,(c,p)=>{this.star(c,x,y,(26+power*26)*(1-p*.35),pal[1],(1-p)**1.5);this.glow(c,x,y,(34+power*30)*(.5+p),pal[0],.75*(1-p));});
    this.burst(x,y,pal,{n:8+power*8|0,speed:220+power*120,life:.38});
    this.burst(x,y,pal,{n:4+power*3|0,speed:90,type:'glow',s:9+power*3,life:.45});
    if(ring)this.ring(at,pal,{r:30+power*26,dur:260+power*60});
    if(dark||power>=1.5)this.debris(x,y,{n:5+power*4|0});
  }
  // 바닥에 깔리는 타원 충격파
  ring(at,pal,{r=60,dur=320,flat=.5,w=2.2,delay=0}={}){
    const go=()=>this.add(dur,(c,p)=>{const e=eOut(p),a=(1-p)**1.3;c.beginPath();c.ellipse(at.x,at.y,r*e+4,(r*e+4)*flat,0,0,TAU);c.globalAlpha=a*.35;c.strokeStyle=rgba(pal[0],1);c.lineWidth=w*4;c.stroke();c.globalAlpha=a;c.strokeStyle=rgba(pal[1],1);c.lineWidth=w;c.stroke();});
    delay?this.at(delay,go):go();
  }
  // ── 투사체 ──
  shot(from,to,pal,{dur=260,shape='orb',size=9,arc=0,onHit,power=1,spin=14,silent=false}={}){
    const dx=to.x-from.x,dy=to.y-from.y,ang=Math.atan2(dy,dx),dist=Math.hypot(dx,dy)||1;let seed=0,tail=[];
    this.add(dur,(c,p,age)=>{
      const e=shape==='bolt'?eIn(p)*.55+p*.45:p,x=from.x+dx*e,y=from.y+dy*e-arc*4*e*(1-e),a=p<.08?p/.08:1;
      if(shape==='bolt'){ // 참고 영상: 들쭉날쭉한 번개 줄기가 위로 솟구침
        const back=Math.min(dist*e,120),bx=x-Math.cos(ang)*back,by=y-Math.sin(ang)*back;
        if(age-seed>34||!tail.length){seed=age;tail=this.jag(bx,by,x,y,13,3);}else tail[tail.length-1]=[x,y];
        this.path(c,tail,pal,a,1.7);this.glow(c,x,y,22,pal[0],a);this.star(c,x,y,20,pal[1],a);
        if(Math.random()<.7)this.p({x:x+rnd(-6,6),y:y+rnd(-6,6),vx:rnd(-40,40),vy:rnd(20,120),g:300,type:'debris',s:rnd(1,2.6),s2:.5,life:rnd(.3,.6),col:[20,18,26],pow:.5});
      }else if(shape==='arrow'||shape==='bullet'){
        const l=shape==='bullet'?58:36,w=shape==='bullet'?1.6:2.4,bx=x-Math.cos(ang)*l,by=y-Math.sin(ang)*l,g=c.createLinearGradient(bx,by,x,y);g.addColorStop(0,rgba(pal[0],0));g.addColorStop(1,rgba(pal[1],1));
        c.globalAlpha=a;c.strokeStyle=g;c.lineCap='round';c.lineWidth=w*3;c.beginPath();c.moveTo(bx,by);c.lineTo(x,y);c.stroke();c.strokeStyle='#fff';c.lineWidth=w;c.beginPath();c.moveTo(lerp(bx,x,.55),lerp(by,y,.55));c.lineTo(x,y);c.stroke();this.glow(c,x,y,size*1.3,pal[0],a);
        if(shape==='arrow'&&Math.random()<.8)this.p({x,y,vx:rnd(-25,25),vy:rnd(-25,25),s:rnd(2,4),life:.3,col:pal[1]});
      }else if(shape==='blade'){
        const r=size*2.1,rot=age/1000*spin;c.save();c.translate(x,y);c.rotate(rot);c.globalAlpha=a;for(let i=0;i<4;i++){c.rotate(TAU/4);const g=c.createLinearGradient(0,0,r,0);g.addColorStop(0,'#fff');g.addColorStop(1,rgba(pal[0],0));c.fillStyle=g;c.beginPath();c.moveTo(0,-3);c.quadraticCurveTo(r*.7,-r*.45,r,0);c.quadraticCurveTo(r*.5,-2,0,3);c.fill();}c.restore();this.glow(c,x,y,r*1.2,pal[0],a*.7);
        this.p({x,y,s:size,s2:1,life:.22,col:pal[0],a:.5});
      }else if(shape==='rock'){
        c.globalCompositeOperation='source-over';c.globalAlpha=a;c.fillStyle='#17130f';c.beginPath();c.arc(x,y,size,0,TAU);c.fill();c.globalCompositeOperation='lighter';this.glow(c,x,y,size*2.2,pal[0],a*.8);this.glow(c,x-size*.3,y-size*.9,size*.9,pal[1],a);
        this.p({x,y,vx:rnd(-20,20),vy:rnd(-20,20),s:size*.9,s2:1,life:.3,col:pal[0],a:.6});
      }else{ // orb / star
        this.glow(c,x,y,size*2.4,pal[0],a);this.glow(c,x,y,size*1.1,pal[1],a);this.glow(c,x,y,size*.55,WHITE,a);
        if(shape==='star')this.star(c,x,y,size*2.6,pal[1],a);
        this.p({x:x+rnd(-3,3),y:y+rnd(-3,3),vx:-Math.cos(ang)*40+rnd(-20,20),vy:-Math.sin(ang)*40+rnd(-20,20),s:size*rnd(.5,.9),s2:0,life:rnd(.2,.4),col:Math.random()<.5?pal[0]:pal[1]});
      }
    },{end:()=>{if(!silent)this.impact(to,pal,{power,dark:shape==='bolt'||shape==='rock'});onHit?.();}});
  }
  // 순간 광선
  beam(from,to,pal,{dur=280,w=5,onHit}={}){
    const pts=this.jag(from.x,from.y,to.x,to.y,3,2);
    this.add(dur,(c,p)=>{const a=(1-p)**1.2,k=1-p*.7;this.path(c,pts,pal,a,w*k*.55);this.glow(c,from.x,from.y,26*k,pal[1],a);});
    this.impact(to,pal,{power:1.3});onHit?.();
  }
  // 베기: 초승달 궤적
  slash(at,pal,{angle=-.9,len=74,dur=190,w=9,delay=0}={}){
    const go=()=>{const R=len*.95,cx=at.x-Math.cos(angle+Math.PI/2)*R*.8,cy=at.y-Math.sin(angle+Math.PI/2)*R*.8,mid=angle+Math.PI/2,span=1.25;
      this.add(dur,(c,p)=>{const head=eOut(clamp(p/.45)),fade=p<.45?1:1-(p-.45)/.55,N=14;c.lineCap='round';
        for(let i=0;i<N;i++){const t0=i/N,t1=(i+1)/N;if(t1>head)break;const a0=mid-span/2+span*t0,a1=mid-span/2+span*t1,th=Math.sin(Math.PI*((t0+t1)/2))*w;
          c.beginPath();c.arc(cx,cy,R,a0,a1);c.globalAlpha=fade*.35;c.strokeStyle=rgba(pal[0],1);c.lineWidth=th*2.4+1;c.stroke();c.globalAlpha=fade;c.strokeStyle=rgba(pal[1],1);c.lineWidth=th+.5;c.stroke();c.strokeStyle='#fff';c.lineWidth=th*.45;c.stroke();}
      });
      this.burst(at.x,at.y,pal,{n:7,speed:230,life:.3,dir:angle,spread:1.2});};
    delay?this.at(delay,go):go();
  }
  // 빛 기둥 (치유·정화)
  pillar(at,pal,{w=58,h=170,dur=760}={}){
    this.add(dur,(c,p)=>{const a=Math.sin(Math.PI*clamp(p*1.15))**.8,ww=w*(.55+.45*eOut(clamp(p*3))),g=c.createLinearGradient(0,at.y+at.h*.5,0,at.y+at.h*.5-h);g.addColorStop(0,rgba(pal[1],.75*a));g.addColorStop(.5,rgba(pal[0],.32*a));g.addColorStop(1,rgba(pal[0],0));c.fillStyle=g;c.fillRect(at.x-ww/2,at.y+at.h*.5-h,ww,h);c.fillStyle=rgba(WHITE,.4*a);c.fillRect(at.x-ww*.12,at.y+at.h*.5-h,ww*.24,h);});
    this.ring({x:at.x,y:at.y+at.h*.46},pal,{r:w*1.1,dur:520});this.sparkles(at,pal,{dur:dur*.9,n:16});
  }
  // 반짝이 (참고 영상 2: 카드 주변에서 올라오는 별빛)
  sparkles(at,pal,{dur=800,n=14,rise=70}={}){
    for(let i=0;i<n;i++)this.at(rnd(dur*.7),()=>this.p({x:at.x+rnd(-.55,.55)*at.w,y:at.y+rnd(-.2,.5)*at.h,vx:rnd(-8,8),vy:-rnd(rise*.5,rise),type:Math.random()<.55?'star':'glow',s:rnd(4,9),s2:1,life:rnd(.5,.9),col:Math.random()<.5?pal[0]:pal[1],drag:.985,pow:1}));
  }
  // 보호막: 카드를 감싸는 타원 막
  dome(at,pal,{dur=820}={}){
    const rx=at.w*.78,ry=at.h*.64;
    this.add(dur,(c,p)=>{const grow=eOut(clamp(p*4)),a=p<.75?1:(1-p)/.25,sw=p*TAU*1.3;c.save();c.translate(at.x,at.y);c.scale(grow,grow);
      const g=c.createRadialGradient(0,0,ry*.3,0,0,rx);g.addColorStop(0,rgba(pal[0],0));g.addColorStop(.8,rgba(pal[0],.16*a));g.addColorStop(1,rgba(pal[1],.5*a));c.fillStyle=g;c.beginPath();c.ellipse(0,0,rx,ry,0,0,TAU);c.fill();
      c.globalAlpha=a;c.strokeStyle=rgba(pal[1],1);c.lineWidth=1.6;c.stroke();c.globalAlpha=a*.4;c.strokeStyle=rgba(pal[0],1);c.lineWidth=7;c.stroke();
      c.globalAlpha=a;c.strokeStyle='#fff';c.lineWidth=2.6;c.lineCap='round';c.beginPath();c.ellipse(0,0,rx,ry,0,sw,sw+.7);c.stroke();c.restore();});
    this.ring({x:at.x,y:at.y+at.h*.45},pal,{r:rx*1.2,dur:420});
  }
  // 카드 테두리에서 뻗는 빛살 (참고 영상 2: 하얗게 번쩍)
  rays(at,pal,{n=34,dur=420,len=62}={}){
    const R=[];for(let i=0;i<n;i++){const a=rnd(TAU),cx=Math.cos(a),cy=Math.sin(a),t=Math.min(at.w/2/Math.abs(cx||1e-6),at.h/2/Math.abs(cy||1e-6));R.push([at.x+cx*t,at.y+cy*t,cx,cy,rnd(len*.35,len),rnd(.8,2.2)]);}
    this.add(dur,(c,p)=>{const a=(1-p)**1.6,e=eOut(p);c.lineCap='round';for(const[x,y,cx,cy,l,w]of R){const g=c.createLinearGradient(x,y,x+cx*l,y+cy*l);g.addColorStop(0,rgba(pal[1],a));g.addColorStop(1,rgba(pal[0],0));c.strokeStyle=g;c.globalAlpha=1;c.lineWidth=w;c.beginPath();c.moveTo(x+cx*l*e*.25,y+cy*l*e*.25);c.lineTo(x+cx*l*(.4+.6*e),y+cy*l*(.4+.6*e));c.stroke();}
      this.glow(c,at.x,at.y,at.h*(.75+.3*e),pal[0],a*.55);});
  }
  // 광역: 바닥 균열 그물 + 폭발 (참고 영상 1의 초록 광역기)
  cracks(center,pal,{R=165,dur=1700,flat=.56,burst=true}={}){
    // 벌집 격자의 꼭짓점을 흩뜨려 갈라진 바닥 무늬(다각형 칸)를 만든다
    const s=.21,V=new Map(),E=[],key=(x,y)=>Math.round(x*500)+':'+Math.round(y*500);
    const vert=(x,y)=>{const k=key(x,y);let v=V.get(k);if(!v){v=[x+rnd(-.3,.3)*s,y+rnd(-.3,.3)*s];V.set(k,v);}return v;};
    const seen=new Set();
    for(let q=-6;q<=6;q++)for(let r=-6;r<=6;r++){const cx=s*Math.sqrt(3)*(q+r/2),cy=s*1.5*r;if(Math.hypot(cx,cy)>1.05)continue;
      for(let i=0;i<6;i++){const a0=Math.PI/6+i*Math.PI/3,a1=a0+Math.PI/3,x0=cx+s*Math.cos(a0),y0=cy+s*Math.sin(a0),x1=cx+s*Math.cos(a1),y1=cy+s*Math.sin(a1),k0=key(x0,y0),k1=key(x1,y1),ek=k0<k1?k0+'|'+k1:k1+'|'+k0;if(seen.has(ek))continue;seen.add(ek);
        const n=vert(x0,y0),m=vert(x1,y1),d=Math.max(Math.hypot(n[0],n[1]),Math.hypot(m[0],m[1]));if(d<=1.02)E.push([n,m,d]);}}
    this.add(dur,(c,p,age)=>{const reveal=age/240,a=age<520?1:Math.max(0,1-(age-520)/(dur-520));c.lineCap='round';
      for(const[n,m,d]of E){if(d>reveal)continue;const hot=age<420?1+(1-age/420)*1.2:1,k=a*(1-d*.55);c.beginPath();c.moveTo(center.x+n[0]*R,center.y+n[1]*R*flat);c.lineTo(center.x+m[0]*R,center.y+m[1]*R*flat);c.globalAlpha=clamp(k*.32*hot);c.strokeStyle=rgba(pal[0],1);c.lineWidth=6;c.stroke();c.globalAlpha=clamp(k*hot);c.strokeStyle=rgba(pal[1],1);c.lineWidth=1.5;c.stroke();}
      c.save();c.translate(center.x,center.y);c.scale(1,flat);this.glow(c,0,0,R*(1-p*.3),pal[0],a*.4);c.restore();});
    if(burst){this.add(340,(c,p)=>{this.glow(c,center.x,center.y,R*(.4+1.1*eOut(p)),pal[1],(1-p)**1.6);this.glow(c,center.x,center.y,R*(.25+.6*eOut(p)),WHITE,(1-p)**2.2);this.star(c,center.x,center.y,R*1.1*(1-p*.4),pal[1],(1-p)**1.6);});
      for(let i=0;i<(this.lite?8:22);i++){const a=rnd(TAU),v=rnd(300,760);this.p({x:center.x,y:center.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v*flat-70,s:rnd(14,32),s2:3,life:rnd(.32,.6),col:pal[0],core:true,drag:.9});}
      this.debris(center.x,center.y,{n:16,speed:420,up:160});this.burst(center.x,center.y,pal,{n:22,speed:520,life:.5});}
  }
  // 얼음 가시
  spikes(at,pal,{n=5,dur=760}={}){
    const base=at.y+at.h*.42,S=[];for(let i=0;i<n;i++)S.push([at.x+(i-(n-1)/2)*at.w*.26+rnd(-4,4),rnd(42,96),rnd(-.28,.28),rnd(7,12),rnd(0,70)]);
    this.add(dur,(c,p,age)=>{c.lineJoin='round';for(const[x,h,tilt,w,d]of S){const g=eOut(clamp((age-d)/130)),a=p<.7?1:(1-p)/.3;if(g<=0)continue;const tx=x+Math.sin(tilt)*h*g,ty=base-Math.cos(tilt)*h*g;
      const gr=c.createLinearGradient(x,base,tx,ty);gr.addColorStop(0,rgba(pal[0],.25*a));gr.addColorStop(1,rgba(pal[1],.95*a));c.fillStyle=gr;c.globalAlpha=1;c.beginPath();c.moveTo(x-w,base);c.lineTo(tx,ty);c.lineTo(x+w,base);c.closePath();c.fill();c.strokeStyle=rgba(WHITE,.8*a);c.lineWidth=1;c.beginPath();c.moveTo(x-w*.2,base);c.lineTo(tx,ty);c.stroke();}},
      {end:()=>{for(const[x,h]of S)this.burst(x,base-h*.5,pal,{n:4,speed:150,type:'shard',s:4,life:.5,g:420});}});
    this.ring({x:at.x,y:base},pal,{r:at.w*.9,dur:380});
  }
  // 불길
  flames(at,pal,{dur=900,rate=3}={}){
    const o=this.add(dur,()=>{for(let i=0;i<rate;i++)this.p({x:at.x+rnd(-.42,.42)*at.w,y:at.y+rnd(-.1,.5)*at.h,vx:rnd(-14,14),vy:-rnd(60,150),s:rnd(9,17),s2:1,life:rnd(.35,.6),col:Math.random()<.6?pal[0]:pal[1],core:Math.random()<.3,drag:.97,pow:1.1});
      if(Math.random()<.35)this.p({x:at.x+rnd(-.4,.4)*at.w,y:at.y+rnd(0,.4)*at.h,vx:rnd(-40,40),vy:-rnd(120,220),type:'spark',s:1.3,life:.5,col:pal[1]});});
    return o;
  }
  // 사슬/갈고리 (끌어오기)
  tether(from,to,pal,{dur=520,onHit}={}){
    let hit=false;
    this.add(dur,(c,p)=>{const out=p<.35?eOut(p/.35):1,a=p>.8?(1-p)/.2:1,x=lerp(from.x,to.x,out),y=lerp(from.y,to.y,out);
      c.setLineDash([7,5]);c.lineCap='round';c.beginPath();c.moveTo(from.x,from.y);c.lineTo(x,y);c.globalAlpha=a*.35;c.strokeStyle=rgba(pal[0],1);c.lineWidth=9;c.stroke();c.globalAlpha=a;c.strokeStyle=rgba(pal[1],1);c.lineWidth=3;c.stroke();c.setLineDash([]);
      this.glow(c,x,y,16,pal[1],a);this.star(c,x,y,18,pal[1],a);if(!hit&&p>=.35){hit=true;this.impact(to,pal,{power:.8});onHit?.();}});
  }
  // 흡수되는 구슬 (흡혈)
  orbs(from,to,pal,{n=6,dur=460,onDone}={}){
    for(let i=0;i<n;i++){const cx=lerp(from.x,to.x,.5)+rnd(-70,70),cy=lerp(from.y,to.y,.5)+rnd(-60,60),s=rnd(5,9);
      this.at(i*45,()=>this.add(dur,(c,p)=>{const e=eIO(p),u=1-e,x=u*u*from.x+2*u*e*cx+e*e*to.x,y=u*u*from.y+2*u*e*cy+e*e*to.y;this.glow(c,x,y,s*2,pal[0],1);this.glow(c,x,y,s*.8,WHITE,1);if(Math.random()<.6)this.p({x,y,s:s*.8,s2:0,life:.25,col:pal[1]});},{end:i===n-1?onDone:undefined}));}
  }
  // 강화: 위로 솟는 갈매기 표시
  arrowsUp(at,pal,{n=3,dur=760}={}){
    for(let i=0;i<n;i++){const x=at.x+(i-(n-1)/2)*at.w*.3,d=i*90;this.at(d,()=>this.add(dur-d,(c,p)=>{const y=at.y+at.h*.3-eOut(p)*at.h*.75,a=Math.sin(Math.PI*p),w=9;c.lineCap='round';c.lineJoin='round';c.beginPath();c.moveTo(x-w,y+w*.8);c.lineTo(x,y);c.lineTo(x+w,y+w*.8);c.globalAlpha=a*.4;c.strokeStyle=rgba(pal[0],1);c.lineWidth=8;c.stroke();c.globalAlpha=a;c.strokeStyle=rgba(pal[1],1);c.lineWidth=2.6;c.stroke();}));}
    this.sparkles(at,pal,{dur:dur*.7,n:8});
  }
  // 가시 갑옷
  thorns(at,pal,{n=16,dur=720}={}){
    const T=[];for(let i=0;i<n;i++){const a=i/n*TAU+rnd(-.1,.1);T.push([a,rnd(16,30)]);}
    this.add(dur,(c,p)=>{const g=eOut(clamp(p*5)),a=p<.7?1:(1-p)/.3;for(const[an,l]of T){const cx=Math.cos(an),cy=Math.sin(an),bx=at.x+cx*at.w*.55,by=at.y+cy*at.h*.55,nx=-cy*5,ny=cx*5;c.globalAlpha=a;c.fillStyle=rgba(pal[1],1);c.beginPath();c.moveTo(bx+nx,by+ny);c.lineTo(bx+cx*l*g,by+cy*l*g);c.lineTo(bx-nx,by-ny);c.closePath();c.fill();}this.glow(c,at.x,at.y,at.h*.8,pal[0],a*.3);});
  }
  // 유리처럼 깨짐 (보호막 파괴·사망)
  shatter(at,pal,{n=16,dark=false}={}){
    for(let i=0;i<n;i++){const x=at.x+rnd(-.5,.5)*at.w,y=at.y+rnd(-.5,.5)*at.h,a=Math.atan2(y-at.y,x-at.x)+rnd(-.5,.5),v=rnd(90,300);
      this.p({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-70,g:480,type:dark?'debris':'shard',s:rnd(4,9),s2:2,life:rnd(.45,.9),col:dark?[rnd(30,60)|0,rnd(30,60)|0,rnd(36,70)|0]:(Math.random()<.5?pal[0]:pal[1]),spin:rnd(-10,10),drag:.975,pow:.8});}
    this.burst(at.x,at.y,pal,{n:10,speed:260,life:.45});
  }
  // 그림자 돌진 잔상
  dash(from,to,pal,{dur=150,onHit}={}){
    this.add(dur+160,(c,p,age)=>{const e=clamp(age/dur),a=age<dur?1:1-(age-dur)/160,x=lerp(from.x,to.x,eOut(e)),y=lerp(from.y,to.y,eOut(e)),g=c.createLinearGradient(from.x,from.y,x,y);g.addColorStop(0,rgba(pal[0],0));g.addColorStop(1,rgba(pal[0],a));c.strokeStyle=g;c.lineCap='round';c.globalAlpha=1;c.lineWidth=16;c.beginPath();c.moveTo(from.x,from.y);c.lineTo(x,y);c.stroke();c.strokeStyle=rgba(WHITE,a*.8);c.lineWidth=2;c.stroke();});
    this.at(dur,()=>{this.slash(to,pal,{angle:-.8,len:66});this.slash(to,pal,{angle:-2.35,len:66,delay:70});onHit?.();});
  }
  // 회오리
  tornado(at,pal,{dur=760}={}){
    this.add(dur,(c,p,age)=>{const a=Math.sin(Math.PI*p);c.lineCap='round';for(let i=0;i<6;i++){const y=at.y+at.h*.42-i*at.h*.17,rx=at.w*(.22+i*.1),ph=age/90+i*1.1;c.beginPath();c.ellipse(at.x+Math.sin(age/160+i)*4,y,rx,rx*.3,0,ph,ph+3.6);c.globalAlpha=a*.3;c.strokeStyle=rgba(pal[0],1);c.lineWidth=7;c.stroke();c.globalAlpha=a;c.strokeStyle=rgba(pal[1],1);c.lineWidth=1.8;c.stroke();}
      if(Math.random()<.5)this.p({x:at.x+rnd(-.5,.5)*at.w,y:at.y+rnd(-.3,.4)*at.h,vx:rnd(-90,90),vy:-rnd(40,120),type:'spark',s:1.2,life:.35,col:pal[1]});});
  }
  // 기절 별
  stunStars(at,pal,{dur=1000}={}){
    this.add(dur,(c,p,age)=>{const a=p<.8?1:(1-p)/.2;for(let i=0;i<3;i++){const an=age/170+i*TAU/3,x=at.x+Math.cos(an)*at.w*.42,y=at.y-at.h*.52+Math.sin(an)*7;this.star(c,x,y,9+Math.sin(an)*2,pal[1],a);}});
  }
  // 연쇄 번개
  chain(points,pal,{dur=420,onHit}={}){
    let seg=[],seed=-99;
    this.add(dur,(c,p,age)=>{if(age-seed>45){seed=age;seg=points.slice(1).map((b,i)=>this.jag(points[i].x,points[i].y,b.x,b.y,18,4));}const a=p<.6?1:(1-p)/.4;for(const s of seg)this.path(c,s,pal,a,1.5);for(const q of points)this.glow(c,q.x,q.y,20,pal[0],a*.8);});
    points.slice(1).forEach((q,i)=>this.at(i*70,()=>{this.impact(q,pal,{power:1,dark:true});onHit?.(i);}));
  }
  // 하늘에서 내리꽂는 벼락 (강타 등)
  strike(to,pal,{onHit,power=1.6}={}){
    const top={x:to.x+rnd(-50,50),y:to.y-330};let pts=[],seed=-99;
    this.add(300,(c,p,age)=>{if(age-seed>40){seed=age;pts=this.jag(top.x,top.y,to.x,to.y,26,5);}this.path(c,pts,pal,(1-p)**.8,2.6*(1-p*.5));this.glow(c,to.x,to.y,70*(1-p*.4),pal[1],(1-p));});
    this.impact(to,pal,{power,dark:true});this.cracks(to,pal,{R:70,dur:900,burst:false});onHit?.();
  }
  // 물어뜯기 (누누·트런들)
  bite(at,pal,{dur=300,onHit}={}){
    this.add(dur,(c,p)=>{const cl=eIn(clamp(p/.55)),a=p<.6?1:(1-p)/.4,gap=at.h*.5*(1-cl);for(const s of[-1,1]){c.fillStyle=rgba(pal[1],.92*a);c.globalAlpha=1;for(let i=0;i<4;i++){const x=at.x+(i-1.5)*at.w*.24;c.beginPath();c.moveTo(x-at.w*.11,at.y+s*(gap+at.h*.32));c.lineTo(x,at.y+s*gap);c.lineTo(x+at.w*.11,at.y+s*(gap+at.h*.32));c.closePath();c.fill();}}this.glow(c,at.x,at.y,at.w*.9,pal[0],a*.4*cl);});
    this.at(dur*.55,()=>{this.impact(at,pal,{power:1.3});onHit?.();});
  }
  // 시전 준비: 빛이 모여듦
  charge(at,pal,{dur=230}={}){
    for(let i=0;i<(this.lite?5:11);i++){const a=rnd(TAU),r=rnd(40,74),x=at.x+Math.cos(a)*r,y=at.y+Math.sin(a)*r;this.p({x,y,vx:-Math.cos(a)*r/(dur/1000)*.9,vy:-Math.sin(a)*r/(dur/1000)*.9,s:rnd(4,7),s2:1,life:dur/1000,col:Math.random()<.5?pal[0]:pal[1],drag:1,pow:.3});}
    this.add(dur+140,(c,p)=>this.glow(c,at.x,at.y,at.h*.7*(.5+p*.5),pal[0],Math.sin(Math.PI*p)*.5));
  }
  // 소환: 번쩍 + 빛살 + 바닥 충격파 + 먼지
  summon(at,pal){
    this.rays(at,PAL.white,{n:36,len:70});this.ring({x:at.x,y:at.y+at.h*.44},pal,{r:at.w*1.25,dur:460,w:3});
    for(let i=0;i<12;i++){const a=rnd(TAU);this.p({x:at.x+Math.cos(a)*at.w*.4,y:at.y+at.h*.46,vx:Math.cos(a)*rnd(60,150),vy:Math.sin(a)*30-rnd(4,26),s:rnd(8,15),s2:22,life:rnd(.4,.7),col:[150,128,96],a:.32,drag:.93,pow:1});}
    this.sparkles(at,pal,{dur:500,n:8});
  }
  // 사망: 카드가 조각나 흩어짐
  dissolve(at,pal){this.shatter(at,pal,{n:22,dark:true});this.shatter(at,pal,{n:8});this.glow2(at,pal);}
  glow2(at,pal){this.add(320,(c,p)=>this.glow(c,at.x,at.y,at.h*(.6+p*.5),pal[0],(1-p)*.5));}
  // 지속 불씨 (화상 상태 표시용, 가볍게)
  ember(at,pal){this.p({x:at.x+rnd(-.4,.4)*at.w,y:at.y+rnd(-.2,.45)*at.h,vx:rnd(-10,10),vy:-rnd(50,110),s:rnd(6,12),s2:1,life:rnd(.3,.5),col:Math.random()<.6?pal[0]:pal[1],drag:.97});}
  // 서리 폭발
  frost(at,pal){this.burst(at.x,at.y,pal,{n:12,speed:210,type:'shard',s:4.5,life:.6,g:260});this.burst(at.x,at.y,pal,{n:8,speed:70,type:'glow',s:13,life:.6});this.ring({x:at.x,y:at.y+at.h*.42},pal,{r:at.w,dur:420});}
}
