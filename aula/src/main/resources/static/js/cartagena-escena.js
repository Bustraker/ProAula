(()=>{
const W=800,H=491,HZ=300,CYCLE=84,TAU=Math.PI*2,LOOP=16,STOP=300;
const root=document.getElementById('cg-scene'),cv=root.querySelector('canvas'),g=cv.getContext('2d',{alpha:false,desynchronized:true});
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,ease=t=>t*t*(3-2*t);
const hex=s=>[1,3,5].map(i=>parseInt(s.substr(i,2),16));
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const rgb=(c,a=1)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
let seed=11;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
let t=reduce?7:0,PX=0,PY=0,mx=0,my=0,hover=false,lastV=0,lastX=-240,rot=0,pitch=0,sunX=700,E={bot:[0,0,0]};

/* ---------- Cielo y luz ambiente (ciclo día/noche) ---------- */
const SKY=[[-.4,'#040916','#08122b','#10213f'],[-.15,'#121a45','#3b2d63','#c4506a'],[-.02,'#2b3a73','#b85a7a','#ffa45c'],[.14,'#3f6fb0','#f0a070','#ffd08a'],[.45,'#3d8fd6','#7fc0ee','#cfe9f7'],[1,'#2f84d8','#6fb8ee','#bfe3f7']].map(r=>[r[0],hex(r[1]),hex(r[2]),hex(r[3])]);
const sky=h=>{if(h<=SKY[0][0])return SKY[0].slice(1);for(let i=1;i<SKY.length;i++){const a=SKY[i-1],b=SKY[i];if(h<=b[0]){const u=(h-a[0])/(b[0]-a[0]);return[1,2,3].map(k=>mix(a[k],b[k],u))}}return SKY[SKY.length-1].slice(1)};
function setEnv(h){const s=sky(h);E={h,top:s[0],mid:s[1],bot:s[2],b:lerp(.36,1,clamp((h+.22)/.5)),warm:clamp(1-Math.abs(h-.04)/.3),d:clamp((.07-h)/.3)}}
const T=(c,k=1)=>{const w=E.warm,m=[1+.12*w-.1*E.d,1-.02*w,1-.2*w+.4*E.d];return rgb(c.map((v,i)=>clamp((v*.82+E.bot[i]*.18)*E.b*m[i]*k,0,255)))};

/* ---------- Utilidades de dibujo ---------- */
const arch=(cx,by,w,h)=>{g.beginPath();g.moveTo(cx-w/2,by);g.lineTo(cx-w/2,by-h+w/2);g.arc(cx,by-h+w/2,w/2,Math.PI,0);g.lineTo(cx+w/2,by);g.closePath()};
const rr=(x,y,w,h,r)=>{g.beginPath();g.roundRect?g.roundRect(x,y,w,h,r):g.rect(x,y,w,h)};
const glow=(x,y,r,c,a)=>{const q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,rgb(c,a));q.addColorStop(1,rgb(c,0));g.fillStyle=q;g.fillRect(x-r,y-r,r*2,r*2)};
const add=fn=>{g.save();g.globalCompositeOperation='lighter';fn();g.restore()};
const lay=(d,fn)=>{g.save();g.translate(PX*d,PY*d*.4);fn();g.restore()};

/* ---------- Datos generados una sola vez ---------- */
const stars=Array.from({length:80},()=>({x:rnd()*W,y:rnd()*(HZ-30),r:.5+rnd()*1.1,p:rnd()*TAU}));
const clouds=Array.from({length:7},()=>{const s=.7+rnd()*.9;return{x:rnd()*1000,y:28+rnd()*150,v:2+rnd()*4,pf:Array.from({length:6},(_,i)=>[(i-2.5)*20*s,(rnd()-.5)*9*s-Math.abs(i-2.5)*2,(15+rnd()*11)*s])}});
const skyline=[];for(let x=-20;x<W+20;){const w=26+rnd()*34;skyline.push({x,w,h:34+rnd()*40,k:rnd()<.18?2:rnd()<.5?1:0});x+=w-2}
const HOUSES=[[-16,84,'#f2c14e',196],[66,70,'#e8795a',206],[134,80,'#3fa7a0',190],[212,70,'#f08a3c',202],[280,86,'#e46a8a',198],[434,80,'#f4b43f',200],[512,70,'#47a3c7',192],[580,78,'#e9795a',204],[656,72,'#8bbf5a',194],[726,90,'#f08a3c',200]].map(([x,w,c,y])=>({x,w,y,c:hex(c),win:[rnd()>.2,rnd()>.3]}));
const flies=Array.from({length:26},()=>({x:rnd()*W,y:HZ-40+rnd()*200,vx:(rnd()-.5)*6,vy:-2-rnd()*5,p:rnd()*TAU}));
const PEOPLE=[{x:512,s:1,sh:[226,92,72],sk:[150,98,68],b:0,w:1},{x:532,s:.95,sh:[44,150,164],sk:[110,72,52],b:.5,w:1},{x:552,s:1.02,sh:[238,196,70],sk:[176,120,88],b:0,w:0}];
let ex=[];

/* ---------- Fondo: horizonte ---------- */
function drawSkyline(){
  g.fillStyle=rgb(mix(E.bot,mix([22,32,64],[120,138,168],E.b),.6));
  skyline.forEach((s,i)=>{const y=HZ+14-s.h;g.fillRect(s.x,y,s.w,s.h+40);
    if(s.k==1){g.beginPath();g.moveTo(s.x-2,y);g.lineTo(s.x+s.w/2,y-14);g.lineTo(s.x+s.w+2,y);g.fill()}
    if(s.k==2){g.beginPath();g.arc(s.x+s.w/2,y,s.w*.32,Math.PI,0);g.fill();g.fillRect(s.x+s.w/2-1,y-s.w*.32-12,2,12)}});
  if(E.d>.1){g.fillStyle=`rgba(255,200,120,${.7*E.d})`;skyline.forEach((s,i)=>{for(let j=0;j<3;j++)if(Math.sin(i*91.7+j*13)>.2)g.fillRect(s.x+5+j*9,HZ+14-s.h+9+(j%2)*12,3,4)})}
}

/* ---------- Casas coloniales con balcones ---------- */
function drawHouses(){
  HOUSES.forEach((o,i)=>{const{x,w,y,c}=o,bot=268;
    g.fillStyle=T(c);g.fillRect(x,y,w,bot-y);g.fillStyle='rgba(0,0,0,.13)';g.fillRect(x+w-9,y,9,bot-y);
    g.fillStyle=T([150,62,46]);g.fillRect(x-3,y-7,w+6,6);g.fillStyle=T(c,1.18);g.fillRect(x-2,y-1,w+4,5);
    [x+w*.22,x+w*.62].forEach((wx,k)=>{const lit=o.win[k]&&E.d>.05;
      arch(wx+8,y+31,16,26);g.fillStyle=lit?`rgba(255,${190+(i*13%40)},110,${.55+.4*E.d})`:T([38,58,76]);g.fill();g.lineWidth=2;g.strokeStyle=T([248,242,230]);g.stroke();
      g.fillStyle=T([30,92,70]);g.fillRect(wx-5,y+8,4,23);g.fillRect(wx+17,y+8,4,23);
      if(lit)add(()=>glow(wx+8,y+20,26,[255,180,90],.35*E.d))});
    g.fillStyle=T([90,54,36]);g.fillRect(x+4,y+34,w-8,3);g.fillRect(x+4,y+43,w-8,2);
    for(let bx=x+7;bx<x+w-6;bx+=6)g.fillRect(bx,y+36,1.6,8);
    for(let bx=x+12;bx<x+w-10;bx+=18){g.fillStyle=T([40,120,70]);g.beginPath();g.arc(bx,y+32,5,0,TAU);g.fill();g.fillStyle=T([226,48,118]);g.beginPath();g.arc(bx-2,y+29,2.2,0,TAU);g.arc(bx+3,y+31,2,0,TAU);g.fill()}
  });
}

/* ---------- Bandera de Colombia ondeando ---------- */
const FL=[[0,.5,hex('#fcd116')],[.5,.75,hex('#003893')],[.75,1,hex('#ce1126')]];
function flag(){
  const x0=612,y0=132,n=30,dx=1.8,fh=34;
  g.fillStyle=T([60,60,64]);g.fillRect(x0-1.5,y0-6,3,130);g.beginPath();g.arc(x0,y0-7,3,0,TAU);g.fill();
  for(let i=0;i<n;i++){const ph=i*.42-t*5,o=Math.sin(ph)*(.6+i*.13),x=x0+2+i*dx;
    FL.forEach(([a,b,c])=>{g.fillStyle=T(c,1.05);g.fillRect(x,y0+o+a*fh,dx+.6,(b-a)*fh+.5)});
    const s=Math.cos(ph);g.fillStyle=s>0?`rgba(255,255,255,${s*.16})`:`rgba(0,0,0,${-s*.22})`;g.fillRect(x,y0+o,dx+.6,fh)}
}

/* ---------- Muralla ---------- */
function drawWall(){
  const y0=255,y1=335;let q=g.createLinearGradient(0,y0,0,y1);q.addColorStop(0,T([226,188,138]));q.addColorStop(1,T([176,134,92]));
  g.fillStyle=q;g.fillRect(-40,y0,W+80,y1-y0);for(let x=-40;x<W+40;x+=24)g.fillRect(x,y0-9,14,10);
  g.strokeStyle='rgba(60,30,10,.1)';g.lineWidth=1;g.beginPath();
  for(let y=y0+12,r=0;y<y1;y+=12,r++){g.moveTo(-40,y);g.lineTo(W+40,y);for(let x=-40+(r%2)*15;x<W+40;x+=30){g.moveTo(x,y);g.lineTo(x,y+12)}}
  g.stroke();
  g.fillStyle='rgba(0,0,0,.18)';g.fillRect(-40,y1-9,W+80,9);
  g.fillStyle=`rgba(255,226,170,${.22*E.b})`;g.fillRect(-40,y0,W+80,3);
  g.fillStyle=`rgba(255,140,60,${.14*E.warm})`;g.fillRect(-40,y0-9,W+80,y1-y0+9);
  [110,215,585,690].forEach(x=>{arch(x,y1-8,34,50);const f=g.createLinearGradient(0,y1-58,0,y1);f.addColorStop(0,'#1a1214');f.addColorStop(1,T([64,40,34]));g.fillStyle=f;g.fill();g.lineWidth=3;g.strokeStyle=T([240,214,170]);g.stroke();add(()=>glow(x,y1-30,40,[255,170,80],.5*E.d))});
}

/* ---------- Torre del Reloj (reloj con la hora real) ---------- */
function tower(){
  const sd=[196,160,112],sc=[234,208,162];
  const blk=(x,y,w,h)=>{g.fillStyle=T(sc);g.fillRect(x,y,w,h);g.fillStyle=T(sd);g.globalAlpha=.5;g.fillRect(x+w*.7,y,w*.3,h);g.globalAlpha=1;g.fillStyle='rgba(255,255,255,.1)';g.fillRect(x,y,w*.07,h)};
  const led=(x,y,w)=>{g.fillStyle=T(sc,1.1);g.fillRect(x,y,w,5);g.fillStyle=T(sd,.85);g.fillRect(x,y+5,w,3)};
  blk(345,235,110,102);blk(360,170,80,66);blk(370,118,60,53);blk(378,90,44,29);
  led(338,231,124);led(352,167,96);led(363,115,74);led(372,87,56);
  arch(400,335,48,68);let q=g.createLinearGradient(0,267,0,335);q.addColorStop(0,'#150f12');q.addColorStop(1,T([70,44,36]));g.fillStyle=q;g.fill();g.lineWidth=3.5;g.strokeStyle=T(sc,1.12);g.stroke();
  add(()=>glow(400,318,46,[255,190,100],.55*E.d));
  [384,400,416].forEach(x=>{arch(x,164,12,27);g.fillStyle=T([36,26,28]);g.fill();g.lineWidth=1.5;g.strokeStyle=T(sc,1.12);g.stroke()});
  [391,409].forEach(x=>{arch(x,113,9,18);g.fillStyle=T([36,26,28]);g.fill()});
  q=g.createLinearGradient(373,0,427,0);q.addColorStop(0,T([214,112,84]));q.addColorStop(1,T([150,66,52]));g.fillStyle=q;g.beginPath();g.ellipse(400,87,27,24,0,Math.PI,0);g.fill();
  g.strokeStyle=T([70,50,40]);g.lineWidth=1.6;g.beginPath();g.moveTo(400,63);g.lineTo(400,48);g.stroke();
  g.save();g.translate(400,54);g.rotate(Math.sin(t*.9)*.35);g.fillStyle=T([60,50,44]);g.beginPath();g.moveTo(-8,0);g.lineTo(7,-2);g.lineTo(7,2);g.fill();g.restore();
  g.fillStyle=T([232,190,80]);g.beginPath();g.arc(400,47,2.6,0,TAU);g.fill();
  const cx=400,cy=202,R=19;
  add(()=>glow(cx,cy,70,[255,210,140],.45*E.d));
  g.fillStyle=T([70,52,44]);g.beginPath();g.arc(cx,cy,R+3.5,0,TAU);g.fill();
  g.fillStyle=T([248,243,228]);g.beginPath();g.arc(cx,cy,R,0,TAU);g.fill();g.fillStyle=`rgba(255,226,150,${.8*E.d})`;g.fill();
  g.strokeStyle='#2a2320';g.lineCap='round';
  for(let i=0;i<12;i++){const a=i*TAU/12,r1=R-(i%3?2.5:4.5);g.lineWidth=i%3?1:1.6;g.beginPath();g.moveTo(cx+Math.cos(a)*r1,cy+Math.sin(a)*r1);g.lineTo(cx+Math.cos(a)*(R-1),cy+Math.sin(a)*(R-1));g.stroke()}
  const n=new Date(),sec=n.getSeconds()+n.getMilliseconds()/1000,mn=n.getMinutes()+sec/60,hr=n.getHours()%12+mn/60;
  const hand=(v,len,wd,col)=>{const a=v*TAU-Math.PI/2;g.strokeStyle=col;g.lineWidth=wd;g.beginPath();g.moveTo(cx,cy);g.lineTo(cx+Math.cos(a)*len,cy+Math.sin(a)*len);g.stroke()};
  hand(hr/12,9,2.4,'#2a2320');hand(mn/60,14,1.8,'#2a2320');hand(sec/60,15,.9,'#c8232c');
  g.fillStyle='#c8232c';g.beginPath();g.arc(cx,cy,1.6,0,TAU);g.fill();
}

/* ---------- Calle, acera, farolas, paradero, gente ---------- */
function street(){
  let q=g.createLinearGradient(0,335,0,362);q.addColorStop(0,T([206,192,168]));q.addColorStop(1,T([160,146,126]));g.fillStyle=q;g.fillRect(-40,335,W+80,28);
  g.strokeStyle='rgba(70,50,30,.14)';g.lineWidth=1;g.beginPath();for(let x=-40;x<W+40;x+=38){g.moveTo(x,335);g.lineTo(x-6,362)}g.moveTo(-40,349);g.lineTo(W+40,349);g.stroke();
  g.fillStyle=T([226,218,200]);g.fillRect(-40,360,W+80,5);g.fillStyle='rgba(0,0,0,.28)';g.fillRect(-40,365,W+80,4);
  q=g.createLinearGradient(0,365,0,520);q.addColorStop(0,T([66,70,82]));q.addColorStop(1,T([30,32,40]));g.fillStyle=q;g.fillRect(-40,365,W+80,160);
  q=g.createLinearGradient(0,365,0,430);q.addColorStop(0,rgb(E.bot,.28));q.addColorStop(1,rgb(E.bot,0));g.fillStyle=q;g.fillRect(-40,365,W+80,70);
  g.fillStyle=T([236,226,170]);for(let x=-30;x<W+40;x+=60)g.fillRect(x,468,34,4);
  const sv=clamp((E.h+.2)/.25);
  add(()=>{g.save();g.translate(sunX,415);g.scale(1,.18);glow(0,0,170,mix([255,160,80],[255,240,200],clamp(E.h*2.5)),.5*sv);g.restore()});
}
function lamp(x){
  g.fillStyle=T([30,34,40]);g.fillRect(x-2,284,4,74);g.fillRect(x-6,350,12,8);g.fillRect(x-4,281,8,4);
  g.beginPath();g.moveTo(x-9,270);g.lineTo(x,260);g.lineTo(x+9,270);g.fill();
  g.fillStyle=`rgba(255,${210+20*(1-E.d)|0},140,${.35+.6*E.d})`;g.beginPath();g.moveTo(x-7,270);g.lineTo(x+7,270);g.lineTo(x+5,282);g.lineTo(x-5,282);g.fill();
  add(()=>{glow(x,276,80,[255,200,120],.6*E.d);glow(x,360,60,[255,200,120],.25*E.d)});
}
function shelter(){
  const x=494,y=358;
  g.fillStyle='rgba(150,200,230,.22)';g.fillRect(x+4,y-44,64,44);
  g.fillStyle=T([40,46,56]);g.fillRect(x,y-48,72,5);g.fillRect(x+2,y-44,3,44);g.fillRect(x+67,y-44,3,44);g.fillRect(x+14,y-14,44,3);
  g.fillStyle=T([60,64,70]);g.fillRect(x+84,y-52,2.5,52);rr(x+76,y-74,19,19,3);g.fillStyle=T([31,111,224]);g.fill();
  g.fillStyle='#fff';g.font='bold 15px system-ui,sans-serif';g.textAlign='center';g.fillText('P',x+85.5,y-59);
  add(()=>glow(x+36,y-40,60,[255,214,150],.45*E.d));
}
function person(x,y,s,sh,sk,walk){
  const sw=walk?Math.sin(t*14)*3:0;g.lineCap='round';g.strokeStyle=T([40,44,60]);g.lineWidth=3.2*s;
  g.beginPath();g.moveTo(x-s,y-14*s);g.lineTo(x-sw*s,y);g.moveTo(x+s,y-14*s);g.lineTo(x+sw*s,y);g.stroke();
  rr(x-5*s,y-31*s,10*s,18*s,4*s);g.fillStyle=T(sh);g.fill();
  g.fillStyle=T(sk);g.beginPath();g.arc(x,y-36*s,4.6*s,0,TAU);g.fill();
}
function people(p){
  PEOPLE.forEach(q=>{const u=q.w?clamp((p-5.9-q.b)/2.1):0;let a=q.w?1-clamp((u-.8)/.2):1;if(q.w&&p<1.2)a*=clamp(p/1.2);
    if(a<=0)return;g.globalAlpha=a;const e=ease(u);person(lerp(q.x,446,e),352+8*e,q.s*(1-.15*e),q.sh,q.sk,u>0&&u<1);g.globalAlpha=1})
}

/* ---------- Palmeras (se mecen con el viento) ---------- */
function palm(x,by,hg,sc,ph){
  const w=Math.sin(t*.9+ph)*.05+Math.sin(t*2.3+ph*2)*.015,ln=(x<400?1:-1)*hg*.12;
  const tx=x+ln+w*hg*.5,ty=by-hg,cx=x-ln*.2,cy=by-hg*.55;
  const P=u=>[(1-u)*(1-u)*x+2*u*(1-u)*cx+u*u*tx,(1-u)*(1-u)*by+2*u*(1-u)*cy+u*u*ty];
  g.lineCap='round';
  for(let i=0;i<14;i++){const a=P(i/14),b=P((i+1)/14);g.lineWidth=(9-4*i/14)*sc;g.strokeStyle=T(i%2?[104,78,56]:[120,90,64]);g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke()}
  for(let k=0;k<11;k++){
    const a=-Math.PI+(k+.5)*Math.PI/11+w*1.6+Math.sin(t*1.7+k+ph)*.035,len=(66+(Math.sin(k*12.9+ph)*.5+.5)*26)*sc,c=Math.cos(a),s=Math.sin(a);
    const x1=tx+c*len,y1=ty+s*len+len*(.18+.5*Math.abs(c)),qx=tx+c*len*.62,qy=ty+s*len*.62,n=len*.11;
    g.fillStyle=T(k%2?[40,122,76]:[28,96,62]);g.beginPath();g.moveTo(tx,ty);g.quadraticCurveTo(qx-s*n,qy+c*n,x1,y1);g.quadraticCurveTo(qx+s*n,qy-c*n,tx,ty);g.fill();
    g.strokeStyle='rgba(180,240,190,.22)';g.lineWidth=1;g.beginPath();g.moveTo(tx,ty);g.quadraticCurveTo(qx,qy,x1,y1);g.stroke()}
  g.fillStyle=T([90,60,40]);for(let i=0;i<3;i++){g.beginPath();g.arc(tx+(i-1)*4*sc,ty+4*sc,3.2*sc,0,TAU);g.fill()}
}

/* ---------- Buseta ---------- */
const busPath=()=>{g.beginPath();g.moveTo(10,-16);g.quadraticCurveTo(0,-16,0,-26);g.lineTo(0,-64);g.quadraticCurveTo(0,-74,10,-74);g.lineTo(166,-74);g.quadraticCurveTo(176,-74,181,-62);g.lineTo(189,-38);g.quadraticCurveTo(191,-30,190,-22);g.quadraticCurveTo(189,-16,181,-16);g.closePath()};
function bus(x,v,open,brake,hz){
  const by=452+Math.sin(rot*1.4)*Math.min(.8,Math.abs(v)/160);
  g.save();g.translate(x,by);
  g.fillStyle='rgba(0,0,0,.35)';g.beginPath();g.ellipse(95,1,104,7,0,0,TAU);g.fill();
  g.translate(95,-14);g.rotate(pitch);g.translate(-95,14);
  const bg=g.createLinearGradient(0,-74,0,-16);bg.addColorStop(0,T([252,252,255],1.02));bg.addColorStop(1,T([200,208,220]));
  busPath();g.fillStyle=bg;g.fill();
  g.save();g.clip();
  g.fillStyle=T([250,200,40]);g.fillRect(0,-41,192,2);g.fillStyle=T([206,32,48]);g.fillRect(0,-39,192,9);g.fillStyle=T([20,58,112]);g.fillRect(0,-30,192,3);
  g.fillStyle='rgba(255,255,255,.92)';g.font='bold 8px system-ui,sans-serif';g.textAlign='left';g.fillText('CARTAGENA',14,-32);
  g.fillStyle='rgba(0,0,0,.16)';g.fillRect(0,-22,192,6);g.restore();
  rr(52,-79,52,6,3);g.fillStyle=T([226,230,238]);g.fill();
  for(let i=0;i<5;i++){const wx=9+i*24;rr(wx,-66,21,24,3);
    const f=g.createLinearGradient(wx,-66,wx+21,-42);f.addColorStop(0,T([42,64,86]));f.addColorStop(1,T([86,126,150]));g.fillStyle=f;g.fill();
    if(E.d>.05){g.fillStyle=`rgba(255,214,140,${.55*E.d})`;g.fill()}
    g.save();g.clip();g.fillStyle='rgba(255,255,255,.16)';g.beginPath();g.moveTo(wx+3,-42);g.lineTo(wx+10,-66);g.lineTo(wx+15,-66);g.lineTo(wx+8,-42);g.fill();g.restore();
    if(i==1||i==3||i==4){g.fillStyle=T([30,30,36]);g.beginPath();g.arc(wx+10.5,-55+Math.sin(rot+i)*.5*Math.min(1,Math.abs(v)/100),3.6,0,TAU);g.fill();g.fillRect(wx+5,-51,11,9)}}
  g.beginPath();g.moveTo(166,-67);g.lineTo(178,-63);g.lineTo(187,-41);g.lineTo(166,-41);g.closePath();
  let q=g.createLinearGradient(166,-67,187,-41);q.addColorStop(0,T([36,56,78]));q.addColorStop(1,T([100,140,164]));g.fillStyle=q;g.fill();
  g.fillStyle='rgba(255,255,255,.18)';g.beginPath();g.moveTo(170,-41);g.lineTo(172,-66);g.lineTo(176,-65);g.lineTo(177,-41);g.fill();
  g.fillStyle=T([210,216,226]);g.fillRect(131,-68,31,50);
  g.save();g.beginPath();g.rect(133,-66,27,46);g.clip();
  g.fillStyle=T([26,30,40]);g.fillRect(133,-66,27,46);
  if(open>0){g.fillStyle=`rgba(255,220,160,${(.3+.4*E.d)*open})`;g.fillRect(133,-66,27,46)}
  const sh=open*13;[133-sh,146.5+sh].forEach(lx=>{g.fillStyle=T([70,100,124]);g.fillRect(lx,-66,13.5,24);g.fillStyle=T([232,236,242]);g.fillRect(lx,-42,13.5,22);g.fillStyle='rgba(255,255,255,.16)';g.fillRect(lx,-66,3,24)});
  g.restore();
  g.fillStyle=T([50,54,62]);rr(166,-21,25,6,2);g.fill();rr(-2,-21,16,6,2);g.fill();
  g.fillStyle='#fff3c4';g.beginPath();g.ellipse(187,-30,3,4,0,0,TAU);g.fill();
  g.fillStyle=brake?'#ff3030':'#a01820';g.fillRect(0,-31,3,10);
  if(hz){g.fillStyle='#ffb020';g.beginPath();g.arc(189,-37,2.4,0,TAU);g.arc(1.5,-36,2.4,0,TAU);g.fill();add(()=>{glow(189,-37,16,[255,176,32],.6);glow(1.5,-36,16,[255,176,32],.6)})}
  [38,152].forEach(wx=>{
    g.fillStyle=T([14,16,20]);g.beginPath();g.arc(wx,-14,18,Math.PI,0);g.fill();
    g.save();g.translate(wx,-14);g.rotate(rot);
    g.fillStyle=T([20,22,26]);g.beginPath();g.arc(0,0,14,0,TAU);g.fill();
    g.fillStyle=T([172,178,188]);g.beginPath();g.arc(0,0,8.2,0,TAU);g.fill();
    g.strokeStyle=T([96,102,112]);g.lineWidth=1.6;g.beginPath();for(let k=0;k<5;k++){const a=k*TAU/5;g.moveTo(0,0);g.lineTo(Math.cos(a)*8,Math.sin(a)*8)}g.stroke();
    g.fillStyle=T([60,64,72]);g.beginPath();g.arc(0,0,2.4,0,TAU);g.fill();g.restore()});
  if(E.d>.05)add(()=>{q=g.createLinearGradient(188,0,340,0);q.addColorStop(0,`rgba(255,235,180,${.45*E.d})`);q.addColorStop(1,'rgba(255,235,180,0)');g.fillStyle=q;g.beginPath();g.moveTo(188,-32);g.lineTo(340,-10);g.lineTo(340,8);g.lineTo(188,-26);g.fill();glow(190,-30,26,[255,235,180],.6*E.d)});
  add(()=>glow(1,-27,14,[255,40,40],brake?.7:.15));
  g.restore();
}
function tag(cx,txt){
  const y=352+Math.sin(t*2.2)*2.5,pu=(t*.9)%1;
  g.strokeStyle=`rgba(61,214,160,${.55*(1-pu)})`;g.lineWidth=2;g.beginPath();g.arc(cx,y-4,10+pu*20,0,TAU);g.stroke();
  g.fillStyle='#34d6a0';g.beginPath();g.arc(cx,y-6,10,0,TAU);g.fill();g.beginPath();g.moveTo(cx-7,y-1);g.lineTo(cx,y+13);g.lineTo(cx+7,y-1);g.fill();
  g.fillStyle='#06281e';g.beginPath();g.arc(cx,y-6,4,0,TAU);g.fill();
  g.font='bold 13px ui-sans-serif,system-ui,sans-serif';g.textAlign='center';const w=g.measureText(txt).width+18;
  rr(cx-w/2,y-48,w,22,11);g.fillStyle='rgba(7,24,40,.84)';g.fill();g.lineWidth=1;g.strokeStyle='rgba(120,220,190,.55)';g.stroke();
  g.fillStyle='#e9fff7';g.fillText(txt,cx,y-33);
}
const busX=p=>p<5.2?lerp(-240,STOP,1-Math.pow(1-p/5.2,2)):p<10.2?STOP:lerp(STOP,900,Math.pow(clamp((p-10.2)/5),2));

/* ---------- Escena completa ---------- */
function draw(dt){
  const th=.2-TAU*t/CYCLE,h=Math.sin(th);setEnv(h);
  const tx=hover?mx:Math.sin(t*.25)*.5,ty=hover?my:Math.cos(t*.2)*.4,e=Math.min(1,dt*3);PX+=(tx-PX)*e;PY+=(ty-PY)*e;
  const k=cv.width/W;g.setTransform(k,0,0,k,0,0);
  const SX=400+360*Math.cos(th),SY=HZ+20-270*Math.sin(th);sunX=SX;

  lay(1.5,()=>{
    const q=g.createLinearGradient(0,-30,0,HZ+40);q.addColorStop(0,rgb(E.top));q.addColorStop(.6,rgb(E.mid));q.addColorStop(1,rgb(E.bot));g.fillStyle=q;g.fillRect(-30,-30,W+60,H+60);
    if(E.d>.02)stars.forEach(s=>{g.fillStyle=`rgba(255,255,240,${E.d*(.45+.55*Math.sin(t*2+s.p))})`;g.beginPath();g.arc(s.x,s.y,s.r,0,TAU);g.fill()});
    const sv=clamp((h+.2)/.25);add(()=>glow(SX,SY,260,mix([255,150,70],[255,236,190],clamp(h*2.5)),.6*sv));
    g.fillStyle=rgb(mix([255,140,60],[255,244,214],clamp(h*3)),sv);g.beginPath();g.arc(SX,SY,24,0,TAU);g.fill();
    const mv=clamp((.12-h)/.25);
    if(mv>0){const a=400-360*Math.cos(th),b=HZ+20+270*Math.sin(th);add(()=>glow(a,b,120,[170,200,255],.35*mv));g.globalAlpha=mv;g.fillStyle='#eef2fa';g.beginPath();g.arc(a,b,17,0,TAU);g.fill();g.fillStyle='rgba(150,165,195,.45)';[[-5,-4,4],[5,3,3],[-1,7,2.2]].forEach(c=>{g.beginPath();g.arc(a+c[0],b+c[1],c[2],0,TAU);g.fill()});g.globalAlpha=1}
    const cc=mix([70,86,124],mix(E.bot,[255,255,255],.55),clamp((h+.25)/.45));
    clouds.forEach(c=>{const x=((c.x+t*c.v)%1000)-100;
      g.fillStyle=rgb(cc.map(v=>v*.72),.8);c.pf.forEach(p=>{g.beginPath();g.arc(x+p[0],c.y+p[1]+5,p[2],0,TAU);g.fill()});
      g.fillStyle=rgb(cc,.92);c.pf.forEach(p=>{g.beginPath();g.arc(x+p[0],c.y+p[1],p[2],0,TAU);g.fill()})});
    if(E.d<.7)for(let i=0;i<5;i++){const bx=((t*22+i*38)%1000)-120,byy=88+i*11+Math.sin(t*.8+i)*8-Math.abs(i-2)*4,f=Math.sin(t*7+i*1.7)*6;
      g.strokeStyle=rgb(mix([20,24,40],E.bot,.35),(1-E.d)*.8);g.lineWidth=1.6;g.beginPath();g.moveTo(bx-9,byy-f*.6);g.quadraticCurveTo(bx-4,byy-f-3,bx,byy);g.quadraticCurveTo(bx+4,byy-f-3,bx+9,byy-f*.6);g.stroke()}
  });
  lay(4,drawSkyline);
  lay(6,()=>{drawHouses();flag();drawWall();tower()});

  const p=t%LOOP,x=busX(p),v=p<.02?0:(x-busX(Math.max(0,p-.016)))/.016;
  if(dt>0){const a=(v-lastV)/dt;pitch+=(clamp(-a/54*.016,-.02,.02)-pitch)*Math.min(1,dt*6);if(x>lastX)rot+=(x-lastX)/14;lastX=x;
    if(v>40&&p>10.3&&Math.random()<dt*30)ex.push({x:x+2,y:432,vx:-18-Math.random()*14,vy:-6-Math.random()*8,l:0,m:.9+Math.random()*.6});
    ex.forEach(o=>{o.l+=dt;o.x+=o.vx*dt;o.y+=o.vy*dt});ex=ex.filter(o=>o.l<o.m)}
  lastV=v;
  const open=clamp((p-5.3)/.5)-clamp((p-9.6)/.5),brake=p>2.8&&p<10.1,hz=p>5.3&&p<9.8&&Math.sin(t*9)>0;
  const state=p<5.2?`Llega en ${Math.ceil((5.2-p)/1.05)} min`:p<10.2?'En parada':'En ruta';

  lay(9,()=>{
    street();lamp(215);lamp(685);palm(176,338,120,.7,2.1);palm(640,338,105,.65,4.3);shelter();people(p);
    bus(x,v,open,brake,hz);
    ex.forEach(o=>{g.fillStyle=T([210,210,214],1);g.globalAlpha=(1-o.l/o.m)*.28;g.beginPath();g.arc(o.x,o.y,3+o.l*9,0,TAU);g.fill();g.globalAlpha=1});
    if(x>-60&&x<W-40)tag(x+95,`Ruta 101 · ${state}`);
  });
  lay(15,()=>{palm(36,352,235,1.25,0);palm(770,352,205,1.1,1.3)});

  flies.forEach(f=>{f.x+=f.vx*dt;f.y+=f.vy*dt;if(f.y<HZ-80){f.y=H-20;f.x=rnd()*W}if(f.x<-10)f.x=W+10;if(f.x>W+10)f.x=-10});
  add(()=>flies.forEach(f=>glow(f.x,f.y,6,[255,214,140],(.2+.6*E.d)*(.5+.5*Math.sin(t*2+f.p)))));
  g.fillStyle=`rgba(255,150,70,${.07*E.warm})`;g.fillRect(0,0,W,H);
  const vg=g.createRadialGradient(W/2,H*.52,H*.35,W/2,H*.52,W*.72);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(2,8,18,.5)');g.fillStyle=vg;g.fillRect(0,0,W,H);
}

/* ---------- Bucle, interacción y rendimiento ---------- */
root.addEventListener('pointermove',e=>{const r=root.getBoundingClientRect();mx=((e.clientX-r.left)/r.width-.5)*2;my=((e.clientY-r.top)/r.height-.5)*2;hover=true});
root.addEventListener('pointerleave',()=>{hover=false});
let raf=0,vis=true,last=0;
const loop=ts=>{raf=0;if(!vis||document.hidden)return;const dt=Math.min(.05,(ts-last)/1000||0);last=ts;t+=dt;draw(dt);raf=requestAnimationFrame(loop)};
const kick=()=>{if(!reduce&&!raf&&vis&&!document.hidden){last=performance.now();raf=requestAnimationFrame(loop)}};
const fit=()=>{const r=root.getBoundingClientRect(),d=Math.min(1.5,devicePixelRatio||1);cv.width=Math.round(r.width*d);cv.height=Math.round(r.height*d);draw(0)};
new ResizeObserver(fit).observe(root);
new IntersectionObserver(en=>{vis=en[0].isIntersecting;kick()}).observe(root);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;last=0}else kick()});
fit();kick();
})();