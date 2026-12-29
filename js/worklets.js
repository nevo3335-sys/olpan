'use strict';
// מעבדי סאונד שרצים בתהליכון השמע. נטענים מ-Blob כדי שהאפליקציה תעבוד גם מקובץ מקומי.
window.WORKLET_SRC = `
const AP=(name,defaultValue,minValue,maxValue)=>({name,defaultValue,minValue,maxValue,automationRate:'k-rate'});
const db=x=>Math.pow(10,x/20);
class Base extends AudioWorkletProcessor{
  constructor(){super();this.alive=true;this.port.onmessage=e=>{if(e.data==='kill')this.alive=false}}
  process(ins,outs,p){
    const o=outs[0],n=o[0].length,i=ins[0];
    if(!this.zero||this.zero.length!==n)this.zero=new Float32Array(n);
    const L=i[0]||this.zero,R=i[1]||L;
    this.run(L,R,o[0],o[1]||o[0],n,k=>p[k][0]);
    return this.alive;
  }
}
const coef=ms=>Math.exp(-1/(sampleRate*ms/1000));

registerProcessor('gate',class extends Base{
  static get parameterDescriptors(){return[AP('thr',-45,-90,0),AP('att',3,.1,100),AP('rel',150,5,1500),AP('range',-60,-90,0)]}
  constructor(){super();this.e=0;this.g=0;this.h=0}
  run(L,R,a,b,n,p){const t=db(p('thr')),ca=coef(p('att')),cr=coef(p('rel')),fl=db(p('range')),ce=coef(10);
    for(let i=0;i<n;i++){const x=Math.max(Math.abs(L[i]),Math.abs(R[i]));this.e=x>this.e?x:this.e*ce;
      if(this.e>t)this.h=sampleRate*.04;else if(this.h>0)this.h--;
      const tg=this.h>0?1:fl,c=tg>this.g?ca:cr;this.g=tg+(this.g-tg)*c;a[i]=L[i]*this.g;b[i]=R[i]*this.g}}
});
registerProcessor('deess',class extends Base{
  static get parameterDescriptors(){return[AP('freq',5500,2000,12000),AP('thr',-30,-60,0),AP('amt',.7,0,1)]}
  constructor(){super();this.l=[0,0,0,0];this.e=0}
  run(L,R,a,b,n,p){const k=1-Math.exp(-2*Math.PI*p('freq')/sampleRate),t=db(p('thr')),am=p('amt'),cr=coef(60),s=this.l;
    for(let i=0;i<n;i++){s[0]+=k*(L[i]-s[0]);s[1]+=k*(s[0]-s[1]);s[2]+=k*(R[i]-s[2]);s[3]+=k*(s[2]-s[3]);
      const hl=L[i]-s[1],hr=R[i]-s[3],x=Math.max(Math.abs(hl),Math.abs(hr));this.e=x>this.e?this.e+(x-this.e)*.05:this.e*cr;
      const g=this.e>t?Math.pow(t/this.e,am):1;a[i]=s[1]+hl*g;b[i]=s[3]+hr*g}}
});
registerProcessor('trans',class extends Base{
  static get parameterDescriptors(){return[AP('att',0,-1,1),AP('sus',0,-1,1)]}
  constructor(){super();this.f=0;this.s=0;this.t=0;this.g=1}
  run(L,R,a,b,n,p){const A=p('att'),S=p('sus'),cf=coef(1),cs=coef(25),cr=coef(60),ct=coef(400);
    for(let i=0;i<n;i++){const x=Math.max(Math.abs(L[i]),Math.abs(R[i]))+1e-6;
      this.f=x>this.f?x+(this.f-x)*cf:x+(this.f-x)*cr;this.s=x>this.s?x+(this.s-x)*cs:x+(this.s-x)*cr;this.t=x>this.t?x+(this.t-x)*cf:x+(this.t-x)*ct;
      const at=Math.min(2,Math.max(0,Math.log2(this.f/this.s))),su=Math.min(2,Math.max(0,Math.log2(this.t/this.f)));
      const tg=Math.pow(2,A*at*1.2+S*su*.9);this.g+=(tg-this.g)*.02;a[i]=L[i]*this.g;b[i]=R[i]*this.g}}
});
registerProcessor('crush',class extends Base{
  static get parameterDescriptors(){return[AP('bits',8,1,16),AP('down',4,1,50),AP('mix',1,0,1)]}
  constructor(){super();this.c=0;this.x=0;this.y=0}
  run(L,R,a,b,n,p){const q=Math.pow(2,p('bits')-1),d=p('down'),m=p('mix');
    for(let i=0;i<n;i++){if(++this.c>=d){this.c-=d;this.x=Math.round(L[i]*q)/q;this.y=Math.round(R[i]*q)/q}
      a[i]=L[i]*(1-m)+this.x*m;b[i]=R[i]*(1-m)+this.y*m}}
});
registerProcessor('limit',class extends Base{
  static get parameterDescriptors(){return[AP('drive',0,-12,24),AP('ceil',-.5,-24,0),AP('rel',120,10,1000)]}
  constructor(){super();this.N=Math.round(sampleRate*.004);this.bl=new Float32Array(this.N);this.br=new Float32Array(this.N);this.w=0;this.g=1;this.hold=0;this.tg=1}
  run(L,R,a,b,n,p){const d=db(p('drive')),c=db(p('ceil')),r=1-coef(p('rel')),N=this.N,at=1-Math.exp(-5/N);
    for(let i=0;i<n;i++){const l=L[i]*d,q=R[i]*d,x=Math.max(Math.abs(l),Math.abs(q)),need=x>c?c/x:1;
      if(need<this.tg){this.tg=need;this.hold=N*2}else if(this.hold>0)this.hold--;else this.tg+=(1-this.tg)*r;
      this.g+=(this.tg-this.g)*(this.tg<this.g?at:1);
      const ol=this.bl[this.w]*this.g,or=this.br[this.w]*this.g;this.bl[this.w]=l;this.br[this.w]=q;this.w=(this.w+1)%N;
      a[i]=ol>c?c:ol<-c?-c:ol;b[i]=or>c?c:or<-c?-c:or}}
});
// הזזת גובה: שני ראשי קריאה שמתחלפים בעמעום הדדי
class Shift{
  constructor(){this.M=16384;this.b=new Float32Array(this.M);this.c=new Float32Array(this.M);this.w=0;this.ph=0;this.W=[2400,2400];this.nW=2400;this.o=[0,0]}
  rd(b,d){const x=this.w-d+this.M*2,i=Math.floor(x),f=x-i,m=this.M-1;return b[i&m]*(1-f)+b[(i+1)&m]*f}
  step(l,r,ratio){this.b[this.w]=l;this.c[this.w]=r;
    const old=this.ph;this.ph+=(1-ratio)/this.W[0];
    if(this.ph>=1||this.ph<0){this.ph-=Math.floor(this.ph);this.W[0]=this.nW}
    if((old<.5)!==(this.ph<.5)&&Math.abs(old-this.ph)<.4)this.W[1]=this.nW;
    const p1=this.ph,p2=(p1+.5)%1,g1=Math.sin(Math.PI*p1)**2,g2=1-g1,d1=2+p1*this.W[0],d2=2+p2*this.W[1];
    this.o[0]=this.rd(this.b,d1)*g1+this.rd(this.b,d2)*g2;this.o[1]=this.rd(this.c,d1)*g1+this.rd(this.c,d2)*g2;
    this.w=(this.w+1)&(this.M-1);return this.o}
}
registerProcessor('pitch',class extends Base{
  static get parameterDescriptors(){return[AP('semi',0,-24,24),AP('mix',1,0,1)]}
  constructor(){super();this.s=new Shift()}
  run(L,R,a,b,n,p){const r=Math.pow(2,p('semi')/12),m=p('mix');
    for(let i=0;i<n;i++){const o=this.s.step(L[i],R[i],r);a[i]=L[i]*(1-m)+o[0]*m;b[i]=R[i]*(1-m)+o[1]*m}}
});
const SC=[[0,2,4,5,7,9,11],[0,2,3,5,7,8,10],[0,2,3,5,7,8,11],[0,1,4,5,7,8,10],[0,2,3,5,7,9,10],[0,1,2,3,4,5,6,7,8,9,10,11]];
registerProcessor('tune',class extends Base{
  static get parameterDescriptors(){return[AP('key',0,0,11),AP('scale',5,0,6),AP('speed',.8,0,1),AP('amt',1,0,1)]}
  constructor(){super();this.s=new Shift();this.N=640;this.d=new Float32Array(this.N);this.dw=0;this.acc=0;this.ac=0;this.cnt=0;this.r=1;this.t=1;this.tmp=new Float32Array(this.N)}
  detect(){const N=this.N,x=this.tmp;let e=0;for(let i=0;i<N;i++){x[i]=this.d[(this.dw+i)%N];e+=x[i]*x[i]}
    if(e/N<2e-5)return 0;
    const fs=sampleRate/4,lo=Math.floor(fs/900),hi=Math.min(Math.floor(fs/70),N/2-2),W=N/2,c=this.cr||(this.cr=new Float32Array(400));
    let best=0;for(let l=lo-1;l<=hi+1;l++){let s=0,m=0;for(let i=0;i<W;i++){const u=x[i],v=x[i+l];s+=u*v;m+=u*u+v*v}c[l]=m>0?2*s/m:0;if(l>=lo&&l<=hi&&c[l]>best)best=c[l]}
    if(best<.75)return 0;
    for(let l=lo;l<=hi;l++)if(c[l]>best*.9&&c[l]>=c[l-1]&&c[l]>=c[l+1]){const den=c[l-1]-2*c[l]+c[l+1];return fs/(l+(den?.5*(c[l-1]-c[l+1])/den:0))}
    return 0}
  run(L,R,a,b,n,p){const sc=Math.round(p('scale')),key=Math.round(p('key')),sp=p('speed'),am=p('amt');
    for(let i=0;i<n;i++){this.acc+=(L[i]+R[i])*.5;if(++this.ac===4){this.d[this.dw]=this.acc/4;this.dw=(this.dw+1)%this.N;this.acc=0;this.ac=0}}
    this.cnt+=n;if(this.cnt>=512){this.cnt=0;const f=this.detect();
      if(f){const m=69+12*Math.log2(f/440);let tg=m;
        if(sc===6){tg=key+48;while(tg<m-6)tg+=12;while(tg>m+6)tg-=12}
        else{let bd=99;const S=SC[sc]||SC[5];for(let q=Math.floor(m)-3;q<=m+4;q++){if(S.includes((((q-key)%12)+12)%12)){const dd=Math.abs(q-m);if(dd<bd){bd=dd;tg=q}}}}
        this.t=Math.pow(2,(tg-m)*am/12);const P=sampleRate/f;let k=2;while(P*(k+2)<=2700)k+=2;this.s.nW=Math.min(P*k,7000)}
      else this.t=1}
    const c=Math.exp(-1/(sampleRate*(.001+.16*(1-sp)*(1-sp))));
    for(let i=0;i<n;i++){this.r=this.t+(this.r-this.t)*c;const o=this.s.step(L[i],R[i],this.r);a[i]=o[0];b[i]=o[1]}}
});
registerProcessor('rec',class extends AudioWorkletProcessor{
  constructor(){super();this.on=true;this.N=4096;this.n=0;this.port.onmessage=()=>{this.on=false;this.send()}}
  send(){if(!this.n)return;const l=this.a.slice(0,this.n),r=this.st?this.b.slice(0,this.n):null;this.port.postMessage({t:this.t,l,r},r?[l.buffer,r.buffer]:[l.buffer]);this.n=0;this.st=false}
  process(ins){const i=ins[0];if(this.on){const L=i[0]||null,R=i[1]||null,m=L?L.length:128;
      if(!this.a){this.a=new Float32Array(this.N);this.b=new Float32Array(this.N)}
      if(!this.n)this.t=currentTime;if(L)this.a.set(L,this.n);else this.a.fill(0,this.n,this.n+m);if(R){if(!this.st){this.st=true;this.b.set(this.a.subarray(0,this.n))}this.b.set(R,this.n)}else if(this.st)this.b.set(this.a.subarray(this.n,this.n+m),this.n);
      this.n+=m;if(this.n>=this.N)this.send()}return this.on}
});
`;
