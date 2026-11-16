export class Sound {
  constructor(){this.ctx=null;this.muted=false;this.last=0;}
  unlock(){if(!this.ctx){const A=window.AudioContext||window.webkitAudioContext;if(A)this.ctx=new A();}this.ctx?.resume().catch(()=>{});}
  play(kind='click'){
    if(!this.ctx||this.muted||this.ctx.state!=='running')return;
    const now=this.ctx.currentTime;if(now-this.last<.035)return;this.last=now;
    const notes={click:[500,680,.07],hover:[370,470,.04],spawn:[90,45,.25],hit:[150,55,.12],ability:[430,940,.3],heal:[600,950,.35],cc:[850,180,.22],win:[440,880,.8],lose:[220,95,.8],banner:[330,660,.5]};
    const [f,end,d]=notes[kind]||notes.click,osc=this.ctx.createOscillator(),gain=this.ctx.createGain();osc.type=['spawn','hit'].includes(kind)?'triangle':'sine';osc.frequency.setValueAtTime(f,now);osc.frequency.exponentialRampToValueAtTime(end,now+d);gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.07,now+.01);gain.gain.exponentialRampToValueAtTime(.0001,now+d);osc.connect(gain);gain.connect(this.ctx.destination);osc.start(now);osc.stop(now+d+.02);osc.onended=()=>{osc.disconnect();gain.disconnect();};
  }
  close(){this.ctx?.close();}
}
