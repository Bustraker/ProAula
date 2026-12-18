(()=>{
if(!window.THREE){document.body.classList.add('dashboard-scene-fallback');console.error('No se pudo cargar Three.js; se mostrará el panel sin la escena 3D.');return}
const $=s=>document.querySelector(s),cl=(v,a,b)=>Math.min(b,Math.max(a,v));
const motionPreference=matchMedia('(prefers-reduced-motion:reduce)');
const isReducedMotion=()=>motionPreference.matches||document.documentElement.classList.contains('accessibility-reduced-motion');
let red=isReducedMotion();
const Z=[
['Castillogrande',.18,'Península residencial al sur de Bocagrande: torres medianas, calles arboladas y vista a la bahía.',[-34,44,10]],
['Bocagrande',.45,'El skyline de la ciudad: torres frente al Caribe, hoteles y la playa más concurrida.',[34,95,-92]],
['Centro histórico',.72,'Ciudad amurallada de calles estrechas y casas coloniales, Patrimonio de la Humanidad.',[-30,20,-186]],
['Getsemaní',.95,'Barrio al pie de la muralla: fachadas de colores, murales y plazas llenas de vida.',[30,18,-258]]];
$('#ch').innerHTML=Z.map((z,i)=>`<button class="chip" data-k="${i}" aria-pressed="false">${z[0]}</button>`).join('');
const IC={route:'<circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5"/>',ticket:'<path d="M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 1 0-6V6H3z"/><path d="M13 6v12"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',bus:'<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 21v-3M16 21v-3"/>',chart:'<path d="M3 3v18h18M7 15l4-4 3 3 5-6"/>',map:'<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14"/>',star:'<path d="m12 3 2.8 6 6.2.8-4.6 4.4 1.2 6.8L12 17.6 6.4 21l1.2-6.8L3 9.8 9.2 9z"/>',bookmark:'<path d="M6 3h12v18l-6-4-6 4z"/>',bell:'<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8zM10 21h4"/>',compass:'<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>'};
const ic=n=>`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
document.querySelectorAll('.tile i').forEach((e,n)=>e.innerHTML=ic(['route','ticket','clock','bus'][n]));
document.querySelectorAll('.pnl .sec>h2').forEach((h,n)=>{h.firstChild.textContent=h.firstChild.textContent.replace(/^\S+\s+/,'');h.insertAdjacentHTML('afterbegin',ic(['chart','map','star'][n]))});
document.querySelectorAll('.em>span').forEach((e,n)=>{e.className='ei';e.innerHTML=ic(['bookmark','bell','compass'][n])});
const ST=[['Inicio',0],['Movilidad',.1],['Rutas',.33],['Favoritos',.6]],sn=document.createElement('nav');sn.className='steps';sn.setAttribute('aria-label','Secciones');
sn.innerHTML=ST.map((s,i)=>`<button data-i="${i}">${s[0]}</button>`).join('');document.body.append(sn);
sn.onclick=e=>{const b=e.target.closest('button');if(b)scrollTo({top:(ST[+b.dataset.i][1]+(b.dataset.i>0?.03:0))*(document.documentElement.scrollHeight-innerHeight),behavior:red?'auto':'smooth'})};
/* escena */
const v=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const cv=$('#c');let rd;
try{rd=new THREE.WebGLRenderer({canvas:cv,antialias:true,alpha:true,powerPreference:'high-performance'})}
catch(error){document.body.classList.add('dashboard-scene-fallback');document.querySelectorAll('.g').forEach(e=>e.inert=false);console.error('No se pudo iniciar la escena 3D del dashboard.',error);return}
const maxScenePixelRatio=()=>Math.min(window.devicePixelRatio||1,matchMedia('(max-width:720px)').matches?1:1.25);
let scenePixelRatio=maxScenePixelRatio(),isUserScrolling=false,scrollStopTimer=0;
rd.setPixelRatio(scenePixelRatio);
function finishDashboardScroll(){isUserScrolling=false;scrollStopTimer=0;document.body.classList.remove('dashboard-scrolling')}
function syncDashboardScrollHint(){document.body.classList.toggle('dashboard-hint-dismissed',window.scrollY>8)}
function handleDashboardScroll(){syncDashboardScrollHint();isUserScrolling=true;document.body.classList.add('dashboard-scrolling');if(scrollStopTimer)clearTimeout(scrollStopTimer);scrollStopTimer=setTimeout(finishDashboardScroll,180);if(red)startScene()}
syncDashboardScrollHint();
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(58,1,1,900);scene.fog=new THREE.Fog(0xe6f0fa,120,700);
const hemi=new THREE.HemisphereLight(0xffffff,0xb8c4d6,.9);scene.add(hemi);const sun=new THREE.DirectionalLight(0xffffff,.7);sun.position.set(-60,120,40);scene.add(sun);
const flat=(w,d,c,x,y,z)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshBasicMaterial({color:c}));m.rotation.x=-Math.PI/2;m.position.set(x,y,z);scene.add(m);return m};
const water=flat(1800,1800,0,0,-1,-120),land=flat(168,372,0,0,0,-123),roads=[flat(15,372,0,0,.1,-123)];
for(let j=0;j<21;j++)roads.push(flat(168,5,0,0,.1,57-j*18));
for(const sg of[-1,1])for(let i=0;i<4;i++)roads.push(flat(5,372,0,sg*(24+i*18),.1,-123));
const tc=document.createElement('canvas');tc.width=32;tc.height=64;const x=tc.getContext('2d');x.fillStyle='#1a73e8';x.fillRect(0,0,32,64);x.strokeStyle='#fff';x.lineWidth=5;x.beginPath();x.moveTo(6,44);x.lineTo(16,30);x.lineTo(26,44);x.stroke();
const tx=new THREE.CanvasTexture(tc);tx.wrapS=tx.wrapT=THREE.RepeatWrapping;tx.repeat.set(1,19);flat(3.2,380,0xffffff,0,.3,-125).material.map=tx;
const rnd=(()=>{let s=7;return()=>(s=s*16807%2147483647)/2147483647})(),B=[];
const PAL=[['#e9e6df','#e2e7ee','#ece9e2'],['#e1e7f0','#d8e0ec','#e8ecf3'],['#f2dcc0','#efcf9f','#f5e6cf'],['#f4b6a6','#f7d58b','#9fd3c7','#c9b6e4','#f2a7b8']],HR=[[16,38],[34,86],[6,13],[7,14]];
for(let j=0;j<0;j++){const z=30-j*24,k=z>-30?0:z>-150?1:z>-222?2:3;
 for(const cx of [-66,-44,-22,22,44,66]){if(rnd()<.06)continue;
  const w=12+rnd()*4,d=13+rnd()*3,h=HR[k][0]+rnd()*(HR[k][1]-HR[k][0]),c=PAL[k][rnd()*PAL[k].length|0];
  if(k==1)B.push({x:cx,z,w,d,h:7,c,k,s:1,a:0});
  B.push({x:cx,z,w:k==1?w*.62:w,d:k==1?d*.62:d,h,c,k,s:1,a:0});}}
var anim=3;
const add=(x,z,w,d,h,k,c)=>B.push({x,z,w,d,h,c:c||PAL[k][rnd()*PAL[k].length|0],k,s:1,a:0,l:.9+rnd()*.2}),ri=(a,b)=>a+rnd()*(b-a);
/* ciudad densa: 20 filas x 14 manzanas, sin huecos; torres altas junto a la avenida y más bajas hacia la orilla */
for(let j=0;j<20;j++){const z=48-j*18,k=z>-30?0:z>-150?1:z>-222?2:3,H=HR[k];
 for(const sg of[-1,1])for(let i=0;i<4;i++){const x=sg*(15+i*18),f=1-.45*i/3;
  if(rnd()<.05){add(x,z,13,13,.4,k,'#8fcf93');continue}
  if(k==1){add(x,z,13,13,7,k);const h=ri(...H)*f;if(rnd()<.3){add(x-3.4,z,5.5,8,h,k);add(x+3.4,z,5.5,8,h*ri(.7,1),k)}else add(x,z,10,10,h,k)}
  else if(k==0)for(const o of[-3.4,3.4])add(x+o,z,6,12,ri(...H)*ri(.8,1.2),k);
  else for(const ox of[-3.4,3.4])for(const oz of[-3.4,3.4])if(rnd()<.93)add(x+ox,z+oz,6,6,ri(...H),k)}}
/* arbolado realista de la avenida (troncos + copas variadas), playa y cerro lejano */
const NT=84,trunkGeo=new THREE.CylinderGeometry(.16,.28,3.2,6);trunkGeo.translate(0,1.6,0);
const TRUNKS=new THREE.InstancedMesh(trunkGeo,new THREE.MeshLambertMaterial(),NT);
const trees=new THREE.InstancedMesh(new THREE.SphereGeometry(2.1,9,7),new THREE.MeshLambertMaterial(),NT);
TRUNKS.frustumCulled=trees.frustumCulled=false;scene.add(TRUNKS);scene.add(trees);
{const tm=new THREE.Matrix4(),tp=new THREE.Vector3(),tq=new THREE.Quaternion(),ts=new THREE.Vector3();
for(let i=0;i<NT;i++){const tx=(i%2?1:-1)*7.2,tz=50-(i>>1)*8.4,sc=.82+(i*37%10)*.038;
 TRUNKS.setMatrixAt(i,tm.compose(tp.set(tx,0,tz),tq,ts.set(sc,sc,sc)));
 trees.setMatrixAt(i,tm.compose(tp.set(tx,3.3*sc,tz),tq,ts.set(sc*1.08,sc*.92,sc*1.08)))}}
const sand=[-1,1].map(s=>flat(14,372,0xeadfba,s*91,.05,-123)),hill=new THREE.Mesh(new THREE.SphereGeometry(1,24,12),new THREE.MeshLambertMaterial());hill.scale.set(110,42,70);hill.position.set(-70,-6,-360);scene.add(hill);
const bg=new THREE.BoxGeometry(1,1,1);bg.translate(0,.5,0);
const UN={value:0};
const bZones=new Float32Array(B.length);
B.forEach((b,i)=>{bZones[i]=b.k});
bg.setAttribute('aZone',new THREE.InstancedBufferAttribute(bZones,1));
const mat=new THREE.MeshPhongMaterial({shininess:22,specular:new THREE.Color(.18,.18,.18)});
mat.onBeforeCompile=s=>{Object.assign(s.uniforms,{uN:UN,uT:skyM.uniforms.uT,uH:skyM.uniforms.uH,uS:skyM.uniforms.uS});
 s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float aZone;\nvarying vec3 vW;varying vec3 vN;varying float vZone;varying float vLy;').replace('#include <begin_vertex>','#include <begin_vertex>\nvW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vN=normal;vZone=aZone;vLy=position.y;');
 s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vW;varying vec3 vN;varying float vZone;varying float vLy;uniform float uN;uniform vec3 uT,uH,uS;').replace('#include <color_fragment>',`#include <color_fragment>
 float sd=1.-step(.5,abs(vN.y));
 float isCol=step(1.5,vZone);
 vec2 cell=mix(vec2(2.6,3.3),vec2(2.4,3.1),isCol);
 vec2 g=vec2(abs(vN.x)>.5?vW.z:vW.x,vW.y)/cell;
 vec2 f=fract(g);
 float grain=fract(sin(dot(floor(vW.xz*3.5)+floor(vW.y*3.5),vec2(12.98,78.23)))*43758.54);
 diffuseColor.rgb*=.94+.09*grain;
 float ao=mix(.68,1.,smoothstep(0.,5.5,vW.y));
 diffuseColor.rgb*=ao;
 float slab=sd*(1.-isCol)*step(f.y,.13)*step(3.2,vW.y);
 diffuseColor.rgb*=1.-.22*slab;
 float pilaster=sd*(1.-isCol)*(step(f.x,.08)+step(.92,f.x));
 diffuseColor.rgb*=1.-.12*clamp(pilaster,0.,1.);
 float parapet=sd*(1.-isCol)*step(.965,vLy);
 diffuseColor.rgb*=1.-.18*parapet;
 float wnX=mix(step(.15,f.x)*step(f.x,.85),step(.26,f.x)*step(f.x,.74),isCol);
 float wnY=mix(step(.21,f.y)*step(f.y,.83),step(.26,f.y)*step(f.y,.78),isCol);
 float upperWn=sd*wnX*wnY*step(3.1,vW.y);
 float groundDoor=sd*isCol*step(.3,f.x)*step(f.x,.7)*step(vW.y,2.7)*step(.3,vW.y);
 float lobbyGl=sd*(1.-isCol)*step(.12,f.x)*step(f.x,.88)*step(vW.y,3.1)*step(.2,vW.y);
 float wn=max(upperWn,max(groundDoor,lobbyGl));
 float recess=wn*(1.-smoothstep(.55,.83,f.y))*.35;
 float colFrame=sd*isCol*(step(.21,f.x)*step(f.x,.79)*step(.21,f.y)*step(f.y,.83)-step(.26,f.x)*step(f.x,.74)*step(.26,f.y)*step(f.y,.78))*step(3.1,vW.y);
 diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.4+vec3(.12,.08,.05),clamp(colFrame,0.,1.));
 float rr=fract(sin(dot(floor(g)+floor(vW.xz/18.),vec2(12.9,78.2)))*43758.5);
 vec3 glassCol=mix(vec3(.09,.18,.3),vec3(.14,.1,.08),isCol)*(1.-recess);
 diffuseColor.rgb=mix(diffuseColor.rgb,mix(glassCol,diffuseColor.rgb*.28+vec3(.03,.06,.11),uN*.72),wn);`).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 vec3 nn=normalize(vNormal),vv=normalize(vViewPosition);
 float fr=.05+.95*pow(1.-clamp(dot(nn,vv),0.,1.),4.);
 vec3 rw=(vec4(reflect(-vv,nn),0.)*viewMatrix).xyz;
 vec3 skRef=mix(uH,uT,pow(max(rw.y,0.),.5));
 skRef+=vec3(1.,.86,.65)*pow(max(dot(rw,uS),0.),36.)*.8*(1.-.65*uN);
 totalEmissiveRadiance+=wn*(1.-isCol*.55)*skRef*(.24+.74*fr)*(1.-.65*uN);
 float blinds=.78+.22*sin(f.y*28.+rr*12.);
 float lit=step(.52,rr)*step(3.1,vW.y)+max(groundDoor,lobbyGl)*step(.35,rr);
 vec3 warmGlow=mix(vec3(1.,.78,.42),vec3(.74,.88,1.),step(.84,rr));
 totalEmissiveRadiance+=wn*uN*clamp(lit,0.,1.)*warmGlow*blinds*(.58+.52*fract(rr*9.7));`)};
const M=new THREE.InstancedMesh(bg,mat,B.length);M.frustumCulled=false;scene.add(M);
/* aceras de manzana para asentar los edificios */
const SIDEWALKS=new THREE.InstancedMesh(bg,new THREE.MeshLambertMaterial(),160);SIDEWALKS.frustumCulled=false;scene.add(SIDEWALKS);
{const sm=new THREE.Matrix4(),sp=new THREE.Vector3(),sq=new THREE.Quaternion(),ss=new THREE.Vector3(13.6,.34,13.6);let si=0;
for(let j=0;j<20;j++){const z=48-j*18;for(const sg of[-1,1])for(let i=0;i<4;i++)SIDEWALKS.setMatrixAt(si++,sm.compose(sp.set(sg*(15+i*18),0,z),sq,ss))}}
/* detalles arquitectónicos 3D: balcones/losas modernas, balcones coloniales, techos de teja, coronas, antenas y faroles */
const balcModItems=[],balcColItems=[];
B.forEach((b,i)=>{
 if(b.k<2&&b.h>16){for(let y=9.8;y<b.h-2.5;y+=9.9)balcModItems.push({bi:i,y})}
 if(b.k>=2&&b.h>6.5){balcColItems.push({bi:i,y:3.5})}
});
const BALC_MOD=new THREE.InstancedMesh(bg,new THREE.MeshLambertMaterial(),Math.max(balcModItems.length,1));BALC_MOD.count=balcModItems.length;BALC_MOD.frustumCulled=false;scene.add(BALC_MOD);
const BALC_COL=new THREE.InstancedMesh(bg,new THREE.MeshLambertMaterial({color:0x4e3221}),Math.max(balcColItems.length,1));BALC_COL.count=balcColItems.length;BALC_COL.frustumCulled=false;scene.add(BALC_COL);
/* detalles arquitectónicos 3D: techos coloniales de teja, coronas/penthouse modernos, antenas y faroles */
const roofColGeo=new THREE.CylinderGeometry(.16,.72,1,4);roofColGeo.rotateY(Math.PI/4);roofColGeo.translate(0,.5,0);
const roofColMat=new THREE.MeshLambertMaterial();
const colIdx=[],modIdx=[],spireIdx=[];
B.forEach((b,i)=>{if(b.k>=2&&b.h>2)colIdx.push(i);else if(b.k<2&&b.h>12)modIdx.push(i);if(b.k===1&&b.h>42)spireIdx.push(i)});
const ROOF_COL=new THREE.InstancedMesh(roofColGeo,roofColMat,Math.max(colIdx.length,1));ROOF_COL.count=colIdx.length;ROOF_COL.frustumCulled=false;scene.add(ROOF_COL);
const ROOF_MOD=new THREE.InstancedMesh(bg,new THREE.MeshLambertMaterial(),Math.max(modIdx.length,1));ROOF_MOD.count=modIdx.length;ROOF_MOD.frustumCulled=false;scene.add(ROOF_MOD);
const spireGeo=new THREE.CylinderGeometry(.06,.18,1,6);spireGeo.translate(0,.5,0);
const SPIRES=new THREE.InstancedMesh(spireGeo,new THREE.MeshLambertMaterial({color:0x94a3b8}),Math.max(spireIdx.length,1));SPIRES.count=spireIdx.length;SPIRES.frustumCulled=false;scene.add(SPIRES);
const BEACONS=new THREE.InstancedMesh(new THREE.SphereGeometry(.38,8,6),new THREE.MeshBasicMaterial({color:0xff4d4d}),Math.max(spireIdx.length,1));BEACONS.count=spireIdx.length;BEACONS.frustumCulled=false;scene.add(BEACONS);
const ROOF_PAL=['#b4583c','#9d4932','#c46a46','#8e3e2b'];
colIdx.forEach((bi,idx)=>ROOF_COL.setColorAt(idx,new THREE.Color(ROOF_PAL[idx%ROOF_PAL.length])));
if(colIdx.length)ROOF_COL.instanceColor.needsUpdate=true;
/* faroles en la avenida principal */
const NL=34,lampPoleGeo=new THREE.CylinderGeometry(.1,.14,5.2,6);lampPoleGeo.translate(0,2.6,0);
const lampHeadGeo=new THREE.SphereGeometry(.38,8,6);
const LAMP_POLES=new THREE.InstancedMesh(lampPoleGeo,new THREE.MeshLambertMaterial({color:0x1e293b}),NL);
const LAMP_HEADS=new THREE.InstancedMesh(lampHeadGeo,new THREE.MeshBasicMaterial({color:0xffe29a}),NL);
LAMP_POLES.frustumCulled=LAMP_HEADS.frustumCulled=false;scene.add(LAMP_POLES);scene.add(LAMP_HEADS);
{const lm=new THREE.Matrix4();for(let i=0;i<NL;i++){const lx=(i%2?1:-1)*8.4,lz=44-(i>>1)*20;LAMP_POLES.setMatrixAt(i,lm.makeTranslation(lx,0,lz));LAMP_HEADS.setMatrixAt(i,lm.makeTranslation(lx,5.3,lz))}}
/* cielo del Caribe: degradado, sol o luna, nubes cumulus y estrellas de noche */
const SU=new THREE.Vector3(-.55,.26,-.8).normalize();
const skyM=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{uT:{value:new THREE.Color()},uH:{value:new THREE.Color()},uS:{value:SU},uN:UN,uTm:{value:0}},
vertexShader:'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
fragmentShader:`varying vec3 vD;uniform vec3 uT,uH,uS;uniform float uN,uTm;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*nz(p);p*=2.05;a*=.5;}return s;}
void main(){vec3 d=normalize(vD);float y=max(d.y,0.);vec3 c=mix(uH,uT,pow(y,.45));float sd=max(dot(d,uS),0.);
c+=vec3(1.,.7,.4)*(pow(sd,8.)*.25+pow(sd,64.)*.5)*(1.-.6*uN);
c+=mix(vec3(1.,.95,.8)*step(.9993,sd)*2.,vec3(.9,.95,1.)*smoothstep(.9992,.9996,sd),uN);
vec2 p=d.xz/(y+.25)*.55+vec2(uTm*.01,0.);float cl=smoothstep(.48,.78,fb(p))*smoothstep(0.,.18,y);
vec3 cc=mix(vec3(1.),vec3(.62,.68,.78),smoothstep(.5,1.,fb(p+.3)));cc=mix(cc,vec3(.06,.1,.22)+uH*.5,uN);c=mix(c,cc,cl*.92);
c+=uN*step(.9975,h(floor(d.xz/(y+.3)*140.)))*smoothstep(.15,.5,y)*(1.-cl);gl_FragColor=vec4(c,1.);}`});
const dome=new THREE.Mesh(new THREE.SphereGeometry(800,32,16),skyM);dome.renderOrder=-1;dome.frustumCulled=false;scene.add(dome);
/* costa caribeña: aguas turquesa con oleaje, palmeras, veleros e islas */
const gc=document.createElement('canvas'),wc=document.createElement('canvas');gc.width=wc.width=64;gc.height=wc.height=2;
{const g=gc.getContext('2d'),l=g.createLinearGradient(0,0,64,0);[[0,'#9ff3e0'],[.3,'#38d0c8'],[.65,'#1c9fd6'],[1,'#0c4f9a']].forEach(s=>l.addColorStop(...s));g.fillStyle=l;g.fillRect(0,0,64,2);
 const g2=wc.getContext('2d'),l2=g2.createLinearGradient(0,0,64,0);[[0,'rgba(255,255,255,0)'],[.8,'rgba(255,255,255,0)'],[.93,'rgba(255,255,255,.8)'],[1,'rgba(255,255,255,0)']].forEach(s=>l2.addColorStop(...s));g2.fillStyle=l2;g2.fillRect(0,0,64,2)}
const lag=[],wv=[];
for(const sg of[-1,1]){const t1=new THREE.CanvasTexture(gc),t2=new THREE.CanvasTexture(wc);
 if(sg<0){t1.wrapS=THREE.RepeatWrapping;t1.repeat.x=-1;t1.offset.x=1}
 t2.wrapS=t2.wrapT=THREE.RepeatWrapping;t2.repeat.set(sg*7,1);
 const a=flat(80,372,0xffffff,sg*190,-.4,-123),b=flat(80,372,0xffffff,sg*190,-.3,-123);
 a.material.map=t1;b.material.map=t2;b.material.transparent=true;b.material.depthWrite=false;lag.push(a,b);wv.push(t2)}
const NP=64,NB=16,pT=new THREE.InstancedMesh(new THREE.CylinderGeometry(.35,.55,9,5).translate(0,4.5,0),new THREE.MeshLambertMaterial(),NP),pC=new THREE.InstancedMesh(new THREE.SphereGeometry(3.4,7,5),new THREE.MeshLambertMaterial(),NP);
const bH=new THREE.InstancedMesh(new THREE.BoxGeometry(1.8,1,5.5).translate(0,.5,0),new THREE.MeshLambertMaterial({color:0xffffff}),NB),bS=new THREE.InstancedMesh(new THREE.ConeGeometry(2,8,3).translate(0,5,0),new THREE.MeshLambertMaterial({color:0xfff8e8}),NB);
const PA=[],BA=[];
{const mt=new THREE.Matrix4(),qq=new THREE.Quaternion(),pp=new THREE.Vector3(),ss=new THREE.Vector3(1,.4,1);
 for(let i=0;i<NP;i++){const x=(i%2?1:-1)*(86+rnd()*8),z=48-(i>>1)*11+rnd()*4;PA[i]=[x,z];pT.setMatrixAt(i,mt.makeTranslation(x,0,z));pC.setMatrixAt(i,mt.compose(pp.set(x,9.4,z),qq,ss))}
 for(let i=0;i<NB;i++){const x=(i%2?1:-1)*(112+rnd()*50),z=30-i*20+rnd()*8;BA[i]=[x,z];bH.setMatrixAt(i,mt.makeTranslation(x,-.2,z));bS.setMatrixAt(i,mt.makeTranslation(x,0,z))}}
[pT,pC,bH,bS].forEach(m=>{m.frustumCulled=false;scene.add(m)});
const ILS=[],isl=(x,z,a,h,b)=>{for(const[sx,sy,sz,y]of[[a+6,1.5,b+6,-.6],[a,h,b,-.4]]){const m=new THREE.Mesh(new THREE.SphereGeometry(1,16,8),new THREE.MeshLambertMaterial());m.scale.set(sx,sy,sz);m.position.set(x,y,z);scene.add(m);ILS.push(m)}};
isl(260,-40,40,9,26);isl(330,-170,60,14,30);isl(240,-250,28,7,20);isl(-330,-110,110,26,70);isl(-290,-290,90,20,55);isl(70,-410,220,24,40);isl(180,10,22,6,16);isl(210,-130,34,8,20);isl(-210,-30,40,10,24);
/* mar: oleaje multicapa, reflejo del cielo con nubes (fresnel), destellos del sol, fondo arenoso con cáusticas, degradado turquesa a azul profundo, espuma y crestas */
lag.forEach(l=>l.visible=false);
const oc=new THREE.ShaderMaterial({uniforms:{uT:skyM.uniforms.uT,uH:skyM.uniforms.uH,uS:skyM.uniforms.uS,uN:UN,uTm:skyM.uniforms.uTm,uFog:{value:new THREE.Color()},uSh:{value:96}},
vertexShader:'varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
fragmentShader:`varying vec3 vP;uniform vec3 uT,uH,uS,uFog;uniform float uN,uTm,uSh;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*nz(p);p=p*2.05+vec2(1.7,9.2);a*=.5;}return s;}
/* cáusticas de luz sobre el fondo arenoso (patrón repetible sin costuras) */
float cs(vec2 p,float t){vec2 i=p;float c=1.;for(int n=0;n<3;n++){float tt=t*(1.-3.5/float(n+1));i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));c+=1./length(vec2(p.x/(sin(i.x+tt)/.005),p.y/(cos(i.y+tt)/.005)));}c/=3.;c=1.17-pow(c,1.4);return pow(abs(c),8.);}
void main(){
vec3 V=cameraPosition-vP;float dist=length(V);V/=dist;vec2 p=vP.xz;float t=uTm;
float nr=1.-smoothstep(30.,240.,dist);
/* oleaje: ondas largas + rizado medio + rizado fino (el detalle se apaga con la distancia para no parpadear) */
vec2 g=vec2(.6,.8)*cos(dot(p,vec2(.6,.8))*.35+t*1.1)*.1+vec2(-.8,.6)*cos(dot(p,vec2(-.8,.6))*.7+t*1.5)*.06+vec2(.2,-1.)*cos(dot(p,vec2(.2,-1.))*1.3+t*2.1)*.03;
g+=(vec2(nz(p*.9+t*.4),nz(p.yx*.9-t*.3))-.5)*.08;
g+=(vec2(nz(p*2.3+vec2(t*.7,-t*.4)),nz(p.yx*2.3+vec2(-t*.5,t*.6)))-.5)*.07*nr;
g+=(vec2(nz(p*5.1+vec2(-t*.9,t*.5)),nz(p.yx*5.1+vec2(t*.8,t*.9)))-.5)*.04*nr*nr;
g*=1.-smoothstep(120.,520.,dist);
vec3 n=normalize(vec3(-g.x,1.,-g.y));
float F=.02+.98*pow(1.-max(dot(n,V),0.),5.);
/* reflejo del cielo con sus nubes y el sol */
vec3 R=reflect(-V,n);R.y=abs(R.y);
vec3 sk=mix(uH,uT,pow(R.y,.45));
if(dist<420.){float fv=fb(R.xz/(R.y+.25)*.55+vec2(t*.01,0.));float co=smoothstep(.48,.78,fv)*smoothstep(0.,.18,R.y);vec3 cc=mix(vec3(1.),vec3(.62,.68,.78),smoothstep(.55,.9,fv));cc=mix(cc,vec3(.06,.1,.22)+uH*.5,uN);sk=mix(sk,cc,co*.92*(1.-smoothstep(240.,420.,dist)));}
float sd=max(dot(R,uS),0.);
sk+=vec3(1.,.8,.55)*(pow(sd,24.)*.35+pow(sd,300.)*1.5)*(1.-.5*uN);
/* destellos del sol sobre las crestas */
float gs=0.;
if(dist<260.&&uN<.9){vec2 q=vec2(nz(p*3.1+vec2(t*1.3,t*.7)),nz(p.yx*3.1+vec2(-t*1.1,t*.9)))-.5;
vec3 R2=reflect(-V,normalize(n+vec3(q.x,0.,q.y)*.5*(1.-.6*smoothstep(80.,260.,dist))));R2.y=abs(R2.y);
gs=pow(max(dot(R2,uS),0.),360.)*3.2*(1.-.55*uN);}
/* profundidad: de turquesa claro junto a la arena a azul profundo mar adentro */
float d=max(max(abs(vP.x)-uSh,0.),max(vP.z-64.,max(-vP.z-310.,0.)));
vec3 c1=mix(vec3(.42,.92,.82),vec3(.06,.6,.82),smoothstep(0.,45.,d)),c2=mix(c1,vec3(.02,.28,.58),smoothstep(30.,160.,d));
c2*=.93+.14*nz(p*.05);
float sv=1.-smoothstep(2.,28.,d),foam=0.,cl2=0.;
if(d<34.){
 /* aguas someras: se ve el fondo de arena con cáusticas */
 if(sv>.01){float ca=cs(mod(p*.5,6.2831853)-250.,t*.5+23.);c2=mix(c2,vec3(.7,.86,.68)*(.8+.7*ca),sv*.9*(1.-.45*smoothstep(8.,28.,d)));}
 /* espuma: lengua de agua irregular en la orilla y rompientes con encaje */
 float ds=d+(nz(p*.28+vec2(0.,t*.08))-.5)*6.;
 float lace=smoothstep(.35,.72,nz(p*2.2+vec2(t*.4,-t*.2)));
 foam=(1.-smoothstep(0.,1.6,ds))*(.55+.45*lace)+smoothstep(.55,1.,sin(ds*.62-t*1.4+nz(p*.35)*2.5))*(1.-smoothstep(1.,22.,ds))*smoothstep(.25,.7,nz(p*1.15+vec2(t*.25,0.)))*smoothstep(1.2,3.,ds)*.55;
 /* de noche: luces de la ciudad temblando sobre el agua */
 cl2=uN*(1.-smoothstep(4.,34.,d))*smoothstep(3.,10.,d)*smoothstep(.45,.9,nz(vec2(p.y*.28,t*.12)))*(.5+.5*sin(d*.8+nz(p*.4)*8.-t*2.));
}else if(dist<520.){
 /* mar abierto: crestas blancas dispersas */
 float hg=cos(dot(p,vec2(.6,.8))*.35+t*1.1)*.5+cos(dot(p,vec2(-.8,.6))*.7+t*1.5)*.3+(nz(p*.7+t*.3)-.5)*.8;
 foam=smoothstep(.78,1.1,hg)*smoothstep(34.,90.,d)*(1.-smoothstep(200.,520.,dist))*.4;
}
vec3 body=c2*mix(vec3(1.),vec3(.1,.2,.42),uN);
float Fs=F*(1.-.35*sv);
vec3 c=mix(body,sk,Fs);
c+=vec3(1.,.92,.75)*gs*(1.-.5*sv);
c+=vec3(1.,.72,.38)*cl2*.35*(1.-Fs);
c=mix(c,mix(vec3(.98,1.,1.),vec3(.55,.66,.86),uN),clamp(foam,0.,1.)*(1.-.4*uN));
gl_FragColor=vec4(mix(c,uFog,smoothstep(120.,700.,dist)),1.);}`});
water.material=oc;water.position.y=-.35;
/* tráfico: sedán, hatchback y SUV modelados, con pintura brillante que refleja el cielo, vidrios, llantas con rin, luces, placas y sombra de contacto; de noche encienden faros y luces traseras */
const CAR=(()=>{
 const K=c=>new THREE.Color(c),LN=[[-4.6,12],[4.6,-12]],PAINT=['#f3c012','#f3c012','#f3c012','#f2f4f7','#f2f4f7','#e4e7eb','#aeb4bd','#6b717b','#2a2e35','#c4272d','#1e5fb3'];
 /* normales suaves: promedia las caras vecinas que forman menos de ~55° para redondear los biseles y dejar las aristas duras */
 const sm=g=>{const p=g.attributes.position.array,n=p.length/9,fn=new Float32Array(n*3),mp=new Map(),o=new Float32Array(p.length),key=i=>Math.round(p[i]*500)+','+Math.round(p[i+1]*500)+','+Math.round(p[i+2]*500);
  for(let t=0;t<n;t++){const i=t*9,ax=p[i+3]-p[i],ay=p[i+4]-p[i+1],az=p[i+5]-p[i+2],bx=p[i+6]-p[i],by=p[i+7]-p[i+1],bz=p[i+8]-p[i+2];
   fn[t*3]=ay*bz-az*by;fn[t*3+1]=az*bx-ax*bz;fn[t*3+2]=ax*by-ay*bx;
   for(let j=0;j<3;j++){const k=key(i+j*3);(mp.get(k)||mp.set(k,[]).get(k)).push(t)}}
  for(let t=0;t<n;t++){const l0=Math.hypot(fn[t*3],fn[t*3+1],fn[t*3+2])||1;
   for(let j=0;j<3;j++){const i=t*9+j*3;let x=0,y=0,z=0;
    for(const u of mp.get(key(i))){const l1=Math.hypot(fn[u*3],fn[u*3+1],fn[u*3+2])||1;if((fn[t*3]*fn[u*3]+fn[t*3+1]*fn[u*3+1]+fn[t*3+2]*fn[u*3+2])/(l0*l1)>.55){x+=fn[u*3];y+=fn[u*3+1];z+=fn[u*3+2]}}
    const l=Math.hypot(x,y,z)||1;o[i]=x/l;o[i+1]=y/l;o[i+2]=z/l}}
  g.setAttribute('normal',new THREE.BufferAttribute(o,3));return g};
 /* silueta lateral (x=largo, y=alto) extruida a lo ancho con bordes redondeados; el frente queda hacia +z */
 const ex=(pts,w,bv,bs)=>{const d=w-2*bv,g=new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(q=>new THREE.Vector2(q[0],q[1]))),{depth:d,bevelEnabled:true,bevelThickness:bv,bevelSize:bv,bevelOffset:-bv,bevelSegments:bs||2,curveSegments:1,steps:1});
  g.translate(0,0,-d/2);g.rotateY(-Math.PI/2);return sm(g)};
 const bx=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z),cyl=(r,w,x,y,z)=>new THREE.CylinderGeometry(r,r,w,14).rotateZ(Math.PI/2).translate(x,y,z),dsc=(r,x,y,z)=>new THREE.CircleGeometry(r,14).rotateY(x>0?Math.PI/2:-Math.PI/2).translate(x,y,z);
 const TY=[
  {L:4.5,W:1.86,R:.36,hy:.74,ty:.82,my:1.1,mz:.82,
   lo:[[-2.15,.3],[2.1,.3],[2.27,.48],[2.28,.68],[2.2,.84],[1.75,.93],[1,1.02],[-1.4,1.04],[-2.15,1],[-2.28,.82],[-2.3,.55]],
   gl:[[[.92,1],[.45,1.4],[-.08,1.4],[-.08,1]],[[-.26,1],[-.26,1.4],[-.88,1.4],[-1.46,1]]],
   co:[[.88,1],[.43,1.38],[-.9,1.38],[-1.42,1]],rf:[[.55,1.39],[.44,1.465],[-.9,1.465],[-1,1.39]]},
  {L:3.9,W:1.78,R:.34,hy:.74,ty:.84,my:1.08,mz:.74,
   lo:[[-1.85,.3],[1.8,.3],[1.96,.48],[1.97,.68],[1.9,.84],[1.5,.93],[.85,1],[-1.6,1.02],[-1.9,.95],[-1.98,.75],[-1.97,.52]],
   gl:[[[.78,.99],[.38,1.42],[-.12,1.42],[-.12,.99]],[[-.3,.99],[-.3,1.42],[-1.38,1.42],[-1.72,1]]],
   co:[[.74,.99],[.36,1.4],[-1.4,1.4],[-1.68,.99]],rf:[[.5,1.41],[.4,1.485],[-1.42,1.485],[-1.5,1.41]]},
  {L:4.6,W:1.96,R:.4,hy:.82,ty:.92,my:1.22,mz:.9,
   lo:[[-2.2,.34],[2.15,.34],[2.31,.55],[2.32,.8],[2.22,1],[1.8,1.1],[1.05,1.16],[-2.2,1.18],[-2.3,1],[-2.32,.62]],
   gl:[[[1,1.15],[.52,1.74],[-.2,1.74],[-.2,1.15]],[[-.38,1.15],[-.38,1.74],[-2,1.74],[-2.14,1.15]]],
   co:[[.96,1.15],[.5,1.72],[-2,1.72],[-2.1,1.15]],rf:[[.62,1.72],[.5,1.8],[-2.05,1.8],[-2.12,1.72]]}];
 /* tipo de material por vértice: 0 plástico/llanta, 1 pintura, 2 vidrio, 3 faro, 4 luz trasera */
 const mg=pt=>{let n=0;pt.forEach(a=>n+=a[0].attributes.position.count);
  const Pp=new Float32Array(n*3),N=new Float32Array(n*3),C=new Float32Array(n*3),Kk=new Float32Array(n);let o=0;
  for(const[g,k,c]of pt){const m=g.attributes.position.count;Pp.set(g.attributes.position.array,o*3);N.set(g.attributes.normal.array,o*3);
   for(let i=0;i<m;i++){C[(o+i)*3]=c.r;C[(o+i)*3+1]=c.g;C[(o+i)*3+2]=c.b;Kk[o+i]=k}o+=m}
  const G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.BufferAttribute(Pp,3));G.setAttribute('normal',new THREE.BufferAttribute(N,3));G.setAttribute('color',new THREE.BufferAttribute(C,3));G.setAttribute('aK',new THREE.BufferAttribute(Kk,1));return G};
 const mk=P=>{const pt=[],add=(g,k,c)=>pt.push([g.index?g.toNonIndexed():g,k,K(c)]),hl=P.L/2,hw=P.W/2;
  add(ex(P.lo,P.W,.09,3),1,'#ffffff');add(ex(P.co,P.W*.82,.04),1,'#ffffff');
  for(const q of P.gl)add(ex(q,P.W*.9,.03),2,'#0c1620');
  add(ex(P.rf,P.W*.9,.05),1,'#ffffff');
  add(bx(P.W-.34,.2,P.L-.9,0,.27,0),0,'#0a0b0d');
  for(const sx of[-1,1]){
   for(const sz of[-1,1]){const z=sz*(hl-.84);
    add(dsc(P.R+.06,sx*(hw+.012),P.R,z),0,'#060708')}
   add(bx(.16,.1,.2,sx*(hw+.1),P.my,P.mz),1,'#ffffff');
   add(bx(.42,.13,.07,sx*(hw-.34),P.hy,hl+.02),3,'#fff6e0');
   add(bx(.46,.12,.07,sx*(hw-.38),P.ty,-hl-.03),4,'#ff2a1c')}
  add(bx(P.W*.4,.12,.06,0,.56,hl+.03),0,'#0e0f12');add(bx(.52,.14,.04,0,.41,hl+.04),0,'#f2c230');
  add(bx(.52,.14,.04,0,.62,-hl-.04),0,'#f2c230');add(bx(P.W*.86,.1,.06,0,.4,-hl-.02),0,'#15161a');
  return mg(pt)};
 /* material: Phong con pintura tintada por instancia, reflejo falso del cielo (fresnel + sol), vidrio espejado y luces emisivas */
 const CU={uT:skyM.uniforms.uT,uH:skyM.uniforms.uH,uS:skyM.uniforms.uS,uN:UN,uG:{value:new THREE.Color()}};
 const cm=new THREE.MeshPhongMaterial({vertexColors:true,shininess:80,specular:new THREE.Color(.36,.36,.36)});
 cm.onBeforeCompile=s=>{Object.assign(s.uniforms,CU);
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float aK,aBr;attribute vec3 aTint;varying float vK,vBr;varying vec3 vTn;varying float vHy;').replace('#include <begin_vertex>','#include <begin_vertex>\nvK=aK;vBr=aBr;vTn=aTint;vHy=position.y;');
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float vK,vBr;varying vec3 vTn;varying float vHy;uniform vec3 uT,uH,uS,uG;uniform float uN;')
   .replace('#include <color_fragment>',`#include <color_fragment>
   float kP=step(.5,vK)*step(vK,1.5),kG=step(1.5,vK)*step(vK,2.5),kH=step(2.5,vK)*step(vK,3.5),kT=step(3.5,vK);
   diffuseColor.rgb=mix(diffuseColor.rgb,vTn*.74,kP);
   diffuseColor.rgb*=mix(.55,1.,smoothstep(.1,.75,vHy))*mix(vec3(1.),vec3(.34,.46,.78),uN);`)
   .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
   vec3 nn=normalize(vNormal),vv=normalize(vViewPosition);
   float fr=.04+.96*pow(1.-clamp(dot(nn,vv),0.,1.),5.);
   vec3 rw=(vec4(reflect(-vv,nn),0.)*viewMatrix).xyz;
   vec3 sk=mix(uH,uT,pow(max(rw.y,0.),.45));sk=mix(sk,uG,smoothstep(0.,-.3,rw.y));
   sk+=vec3(1.,.85,.6)*pow(max(dot(rw,uS),0.),40.)*.8*(1.-.6*uN);
   totalEmissiveRadiance+=sk*(kP*(.1+.8*fr)+kG*(.14+.9*fr))+kH*vec3(1.,.93,.78)*(.5+1.6*uN)+kT*vec3(1.,.12,.08)*(.35+.9*uN+1.8*vBr);`)};
 /* flota: 32 por carril, misma velocidad por carril para que nunca se atraviesen; el tipo y el color varían */
 const cars=[],cnt=[0,0,0];
 for(let i=0;i<64;i++){const r=rnd(),t=r<.42?0:r<.72?1:2;cars.push({x:LN[i%2][0],s:LN[i%2][1],z:40-(i>>1)*340/32+(rnd()-.5)*3,t,i:cnt[t]++,c:PAINT[rnd()*PAINT.length|0],v:0,v0:0,w:0,pit:0,br:0,tm:2+rnd()*10,slow:false,ph:rnd()*6,ld:0})}
 cars.forEach(c=>{c.v=Math.abs(c.s);c.v0=c.v*(.88+rnd()*.22)});
 for(const l of[-1,1]){const ix=cars.map((c,i)=>i).filter(i=>Math.sign(cars[i].s)===l).sort((a,b)=>l*cars[a].z-l*cars[b].z);ix.forEach((i,k)=>cars[i].ld=ix[(k+1)%ix.length])}
 const ms=TY.map((P,t)=>{const n=Math.max(cnt[t],1),g=mk(P),a=new Float32Array(n*3);cars.filter(c=>c.t===t).forEach(c=>K(c.c).toArray(a,c.i*3));
  g.setAttribute('aTint',new THREE.InstancedBufferAttribute(a,3));g.setAttribute('aBr',new THREE.InstancedBufferAttribute(new Float32Array(n),1));const m=new THREE.InstancedMesh(g,cm,n);m.count=cnt[t];m.br=g.attributes.aBr;m.frustumCulled=false;scene.add(m);return m});
 const wm=(()=>{const pt=[],add=(g,k,c)=>pt.push([g.index?g.toNonIndexed():g,k,K(c)]);add(cyl(.36,.26,0,0,0),0,'#141518');
  for(const q of[-1,1]){add(dsc(.225,q*.136,0,0),0,'#b4bac3');add(dsc(.11,q*.142,0,0),0,'#3a3d44');for(let k=0;k<5;k++)add(bx(.012,.05,.17,q*.139,0,.12).rotateX(k*1.2566),0,'#4a4e57')}
  const g=mg(pt);g.setAttribute('aTint',new THREE.InstancedBufferAttribute(new Float32Array(768),3));const w=new THREE.InstancedMesh(g,cm,256);w.frustumCulled=false;scene.add(w);return w})();
 /* sombra de contacto, y de noche el cono de luz de los faros y el resplandor de las luces traseras */
 const cv2=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'));return new THREE.CanvasTexture(c)};
 const stx=cv2(64,128,g=>{g.translate(32,64);g.scale(1,2);const r=g.createRadialGradient(0,0,6,0,0,31);r.addColorStop(0,'rgba(0,0,0,.95)');r.addColorStop(.6,'rgba(0,0,0,.55)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(-32,-32,64,64)});
 const ptx=cv2(64,128,g=>{const im=g.createImageData(64,128);for(let y=0;y<128;y++)for(let x=0;x<64;x++){const u=Math.abs(x-31.5)/32,w=.3+.7*y/128,a=Math.pow(Math.max(0,1-u/w),1.6)*Math.pow(1-y/128,1.4),i=(y*64+x)*4;im.data[i]=im.data[i+1]=im.data[i+2]=255;im.data[i+3]=a*255}g.putImageData(im,0,0)});
 const sh=new THREE.InstancedMesh(new THREE.PlaneGeometry(2.8,5.6).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:stx,transparent:true,depthWrite:false,opacity:.4,color:0x000000}),64),
  lm=()=>new THREE.MeshBasicMaterial({map:ptx,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}),
  hp=new THREE.InstancedMesh(new THREE.PlaneGeometry(4.6,12).translate(0,-6,0).rotateX(-Math.PI/2),lm(),64),
  tp=new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6,3.2).translate(0,-1.6,0).rotateX(-Math.PI/2),lm(),64);
 [sh,hp,tp].forEach(m=>{m.frustumCulled=false;scene.add(m)});
 for(let j=0;j<64;j++){hp.setColorAt(j,K('#000000'));tp.setColorAt(j,K('#000000'))}
 let tt=0;const AX=new THREE.Vector3(1,0,0),qt=new THREE.Quaternion(),qx=new THREE.Quaternion(),qw=new THREE.Quaternion(),o=new THREE.Vector3(),sc=new THREE.Vector3(),m=new THREE.Matrix4(),qa=new THREE.Quaternion(),qb=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI),p=new THREE.Vector3(),one=new THREE.Vector3(1,1,1),col=new THREE.Color();
 return{
  theme(){CU.uG.value.set(v('--land'));sh.material.opacity=UN.value?.5:.38;hp.visible=tp.visible=!!UN.value},
  upd(dt){const nt=UN.value>0;tt+=dt;
   for(let j=0;j<cars.length;j++){const c=cars[j],f=c.s<0?-1:1,q=f>0?qa:qb,P=TY[c.t],ld=cars[c.ld];
    /* conducción: modelo de seguimiento (IDM) con frenadas ocasionales que generan ondas de tráfico */
    if((c.tm-=dt)<0){c.slow=!c.slow&&rnd()<.3;c.tm=c.slow?1.5+rnd()*2:5+rnd()*12}
    const gap=Math.max(.3,((((ld.z-c.z)*f)%340)+340)%340-4.6),v0=c.v0*(c.slow?.35:1),sx=(2+c.v*1.2+c.v*(c.v-ld.v)/Math.sqrt(30))/gap,ac=2.5*(1-Math.pow(c.v/v0,4)-sx*sx);
    c.v=Math.max(0,c.v+ac*dt);c.z+=f*c.v*dt;if(c.z<-300)c.z+=340;else if(c.z>40)c.z-=340;
    c.w+=c.v*dt/P.R;c.pit+=(-ac*.01-c.pit)*Math.min(1,dt*6);c.br+=((ac<-1.2?1:0)-c.br)*Math.min(1,dt*12);ms[c.t].br.array[c.i]=c.br;
    qt.copy(q).multiply(qx.setFromAxisAngle(AX,c.pit));
    m.compose(p.set(c.x,.1+(c.v>.5?Math.sin(tt*c.v*.8+c.ph)*.005:0),c.z),qt,one);ms[c.t].setMatrixAt(c.i,m);
    m.compose(p.set(c.x,.14,c.z),q,one);sh.setMatrixAt(j,m);
    for(let k=0;k<4;k++){o.set((k&1?1:-1)*(P.W/2-.1),P.R,(k&2?1:-1)*(P.L/2-.84)).applyQuaternion(q);qw.copy(q).multiply(qx.setFromAxisAngle(AX,c.w));
     m.compose(p.set(c.x+o.x,.1+o.y,c.z+o.z),qw,sc.setScalar(P.R/.36));wm.setMatrixAt(j*4+k,m)}
    if(nt){p.set(c.x,.16,c.z+f*2.2);const fd=cl(1.15-cam.position.distanceTo(p)/260,0,1);
     m.compose(p,q,one);hp.setMatrixAt(j,m);hp.setColorAt(j,col.setRGB(1,.9,.68).multiplyScalar(fd*.55));
     p.set(c.x,.16,c.z-f*2.2);m.compose(p,f>0?qb:qa,one);tp.setMatrixAt(j,m);tp.setColorAt(j,col.setRGB(1,.08,.04).multiplyScalar(fd*.7))}}
   ms.forEach(a=>{a.instanceMatrix.needsUpdate=true;a.br.needsUpdate=true});sh.instanceMatrix.needsUpdate=wm.instanceMatrix.needsUpdate=true;
   if(nt)hp.instanceMatrix.needsUpdate=tp.instanceMatrix.needsUpdate=hp.instanceColor.needsUpdate=tp.instanceColor.needsUpdate=true}}
})();
/* vida en la costa: palmeras que se mecen con el viento y veleros que cabecean, se balancean y derivan */
const ANI=(()=>{const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),p=new THREE.Vector3(),s=new THREE.Vector3(1,.4,1),o=new THREE.Vector3(1,1,1);
 return ms=>{const t=ms/1e3;
  for(let i=0;i<NP;i++){const[x,z]=PA[i],w=Math.sin(t*1.3+i*1.7)*.035+Math.sin(t*3.1+i)*.012;
   q.setFromEuler(e.set(w*.6,0,w));pT.setMatrixAt(i,m.compose(p.set(x,0,z),q,o));pC.setMatrixAt(i,m.compose(p.set(x-w*9.4,9.4,z+w*5.6),q,s))}
  for(let i=0;i<NB;i++){const[x,z]=BA[i],b=Math.sin(t*1.1+i*2.3)*.08,dz=z+Math.sin(t*.05+i)*6;
   q.setFromEuler(e.set(Math.sin(t*1.3+i)*.04,Math.sin(t*.1+i)*.3,Math.sin(t*.9+i*2)*.05));
   bH.setMatrixAt(i,m.compose(p.set(x,-.2+b,dz),q,o));bS.setMatrixAt(i,m.compose(p.set(x,b,dz),q,o))}
  [pT,pC,bH,bS].forEach(a=>a.instanceMatrix.needsUpdate=true)}})();
const BK=new THREE.Color(),AC=new THREE.Color();
function theme(){red=isReducedMotion();BK.set(v('--bk'));UN.value=BK.r<.9?1:0;anim=3;hemi.color.set(UN.value?'#28467a':'#f3f8ff');hemi.groundColor.set(UN.value?'#081326':'#cbbda8');hemi.intensity=UN.value?.46:.96;sun.color.set(UN.value?'#7ca4dc':'#fff3dc');sun.intensity=UN.value?.34:.95;TRUNKS.material.color.set(UN.value?'#2d2528':'#6e523a');trees.material.color.set(UN.value?'#1f545c':'#3b8c47');hill.material.color.set(UN.value?'#16315f':'#6a9a78');sand.forEach(s=>s.material.color.set(UN.value?'#2a4a86':'#eadfba'));skyM.uniforms.uT.value.set(UN.value?'#020a22':'#2d7fd8');skyM.uniforms.uH.value.set(v('--sky2'));lag.forEach(l=>l.material.color.set(UN.value?'#5575b0':'#ffffff'));pC.material.color.set(UN.value?'#1d5a58':'#3e9b4a');pT.material.color.set(UN.value?'#4a3a3a':'#8a6a45');ILS.forEach((m,i)=>m.material.color.set(i%2?(UN.value?'#17406a':'#4f9a62'):(UN.value?'#2a4a86':'#eadfba')));SIDEWALKS.material.color.set(UN.value?'#142742':'#d9d4c7');BALC_MOD.material.color.set(UN.value?'#233c61':'#dce3ec');ROOF_COL.material.color.set(UN.value?'#5a3b42':'#ffffff');ROOF_MOD.material.color.set(UN.value?'#1d3252':'#b8c5d6');BEACONS.visible=LAMP_HEADS.visible=!!UN.value;AC.set(v('--blue'));scene.fog.color.set(v('--sky2'));oc.uniforms.uFog.value.set(v('--sky2'));land.material.color.set(v('--land'));roads.forEach(r=>r.material.color.set(UN.value?'#111c30':'#49525e'));CAR.theme()}
theme();matchMedia('(prefers-color-scheme:dark)').onchange=theme;new MutationObserver(theme).observe(document.documentElement,{attributes:true});
const KF=[[0,0,72,80,0,40,-90],[.18,0,52,48,0,26,-30],[.45,0,56,-24,0,42,-120],[.72,0,30,-112,0,8,-190],[.95,0,22,-192,0,6,-262],[1,0,16,-214,0,5,-290]];
function path(p){let i=0;while(i<KF.length-2&&p>KF[i+1][0])i++;const a=KF[i],b=KF[i+1],t=cl((p-a[0])/(b[0]-a[0]),0,1),e=t*t*(3-2*t);return a.slice(1).map((n,j)=>n+(b[j+1]-n)*e)}
const LB=Z.map((z,i)=>{const e=document.createElement('button');e.className='lb';e.textContent=z[0];e.inert=true;e.onclick=()=>go(i);$('#lbs').append(e);return e});
const go=k=>scrollTo({top:Z[k][1]*(document.documentElement.scrollHeight-innerHeight),behavior:red?'auto':'smooth'});
document.addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(b)go(+b.dataset.k)});
let cur=-2,sp=0,mx=0,my=0,sx=0,sy=0,t0=0,boot=0;setTimeout(()=>{boot=1;if(red)startScene()},150);
document.querySelectorAll('.g').forEach(e=>e.inert=!e.classList.contains('on'));
function setZone(k){const initialBoot=cur===-2;cur=k;anim=red?1:(initialBoot?24:28);document.querySelectorAll('.chip').forEach((c,i)=>c.setAttribute('aria-pressed',i==k));LB.forEach((e,i)=>e.classList.toggle('sel',i==k));if(red)B.forEach(b=>{b.s=1;b.a=b.k==k?1:0});if(k>=0){$('#zn').textContent=Z[k][0];$('#zd').textContent=Z[k][2]}}
const cnt=e=>{const n=+e.dataset.n,t=performance.now();(function f(now){const u=cl((now-t)/900,0,1);e.textContent=Math.round(n*(1-Math.pow(1-u,3)));u<1&&requestAnimationFrame(f)})(t)};
const rc=new THREE.Raycaster(),nd=new THREE.Vector2();
const hit=e=>{nd.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);rc.setFromCamera(nd,cam);return rc.intersectObject(M)[0]};
addEventListener('pointermove',e=>{mx=e.clientX/innerWidth*2-1;my=e.clientY/innerHeight*2-1;if(e.target===cv)cv.style.cursor=hit(e)?'pointer':'default'});
cv.addEventListener('click',e=>{const h=hit(e);if(h)go(B[h.instanceId].k)});
function updateViewportClearance(){
 const headerEl=$('.user-site-header');
 const topClear=(headerEl?headerEl.getBoundingClientRect().bottom:76)+14;
 const stepsVisible=sn&&getComputedStyle(sn).display!=='none';
 const bottomClear=stepsVisible?(innerHeight-sn.getBoundingClientRect().top)+14:16;
 document.documentElement.style.setProperty('--dash-top',Math.ceil(topClear)+'px');
 document.documentElement.style.setProperty('--dash-bottom',Math.ceil(bottomClear)+'px');
}
const cardSections=Array.from(document.querySelectorAll('.g > .sec'));
function syncCardScrollCues(){
 for(let i=0;i<cardSections.length;i++){
  const sec=cardSections[i];
  const canScroll=sec.scrollHeight>sec.clientHeight+6;
  const atEnd=sec.scrollTop+sec.clientHeight>=sec.scrollHeight-8;
  sec.classList.toggle('is-scrollable',canScroll);
  sec.classList.toggle('is-scrolled-end',!canScroll||atEnd);
 }
}
function initCardScrollCues(){
 cardSections.forEach(sec=>{
  if(!sec.querySelector('.card-scroll-cue')){
   const cue=document.createElement('button');
   cue.type='button';
   cue.className='card-scroll-cue';
   cue.setAttribute('aria-label','Deslizar hacia abajo dentro de esta tarjeta');
   cue.innerHTML='<span>Deslizar para ver más</span> <span aria-hidden="true">↓</span>';
   cue.addEventListener('click',()=>{
    sec.scrollBy({top:Math.max(140,sec.clientHeight*0.55),behavior:red?'auto':'smooth'});
   });
   sec.append(cue);
  }
  sec.addEventListener('scroll',syncCardScrollCues,{passive:true});
 });
 if('ResizeObserver'in window){
  const ro=new ResizeObserver(()=>{updateViewportClearance();syncCardScrollCues()});
  const headerEl=$('.user-site-header');
  if(headerEl)ro.observe(headerEl);
  cardSections.forEach(sec=>ro.observe(sec));
 }
}
let sceneFrame=0,viewW=innerWidth,viewH=innerHeight,maxScroll=Math.max(1,document.documentElement.scrollHeight-innerHeight),lastHz=-1,cueSyncFrame=0;
const skyEl=$('#sky'),labelStates=LB.map(()=>({o:-1,x:-9999,y:-9999,active:false}));
function scheduleCueSync(){if(!cueSyncFrame)cueSyncFrame=requestAnimationFrame(()=>{cueSyncFrame=0;syncCardScrollCues()})}
function size(){const nextPixelRatio=maxScenePixelRatio();if(nextPixelRatio!==scenePixelRatio){scenePixelRatio=nextPixelRatio;rd.setPixelRatio(scenePixelRatio)}viewW=innerWidth;viewH=innerHeight;maxScroll=Math.max(1,document.documentElement.scrollHeight-viewH);rd.setSize(viewW,viewH,false);cam.aspect=viewW/viewH;cam.fov=cam.aspect<1?78:58;cam.updateProjectionMatrix();updateViewportClearance();syncCardScrollCues();if(red)startScene()}
window.addEventListener('resize',size);window.addEventListener('bustraker:accessibility-changed',()=>{updateViewportClearance();syncCardScrollCues();theme();startScene()});initCardScrollCues();size();
const LT=new THREE.Vector3(),W=new THREE.Vector3(),V=new THREE.Vector3(),m4=new THREE.Matrix4(),q=new THREE.Quaternion(),S=new THREE.Vector3(),Pp=new THREE.Vector3(),col=new THREE.Color(),ONE=new THREE.Vector3(1,1,1);
const sectionMeta=Array.from(document.querySelectorAll('.g')).map(el=>({el,at:+el.dataset.at,until:+el.dataset.until||9,on:el.classList.contains('on'),counters:Array.from(el.querySelectorAll('[data-n]'))}));
const stepButtons=Array.from(sn.children);
let matrixReady=false;
function commitBuildingMatrices(){
 B.forEach((b,i)=>{Pp.set(b.x,0,b.z);S.set(b.w,b.h*b.s,b.d);M.setMatrixAt(i,m4.compose(Pp,q,S))});
 M.instanceMatrix.needsUpdate=true;
 balcModItems.forEach((it,idx)=>{const b=B[it.bi];Pp.set(b.x,it.y*b.s,b.z);S.set(b.w*1.06,.34*b.s,b.d*1.06);BALC_MOD.setMatrixAt(idx,m4.compose(Pp,q,S))});
 if(balcModItems.length)BALC_MOD.instanceMatrix.needsUpdate=true;
 balcColItems.forEach((it,idx)=>{const b=B[it.bi];Pp.set(b.x,it.y*b.s,b.z);S.set(b.w*1.09,.55*b.s,b.d*1.09);BALC_COL.setMatrixAt(idx,m4.compose(Pp,q,S))});
 if(balcColItems.length)BALC_COL.instanceMatrix.needsUpdate=true;
 colIdx.forEach((bi,idx)=>{const b=B[bi];Pp.set(b.x,b.h*b.s,b.z);S.set(b.w*1.08,2.1*b.s,b.d*1.08);ROOF_COL.setMatrixAt(idx,m4.compose(Pp,q,S))});
 if(colIdx.length)ROOF_COL.instanceMatrix.needsUpdate=true;
 modIdx.forEach((bi,idx)=>{const b=B[bi],ph=Math.min(3.2,b.h*.08)*b.s;Pp.set(b.x,b.h*b.s,b.z);S.set(b.w*.54,ph,b.d*.54);ROOF_MOD.setMatrixAt(idx,m4.compose(Pp,q,S))});
 if(modIdx.length)ROOF_MOD.instanceMatrix.needsUpdate=true;
 spireIdx.forEach((bi,idx)=>{const b=B[bi],ph=Math.min(3.2,b.h*.08)*b.s,sh=6.2*b.s;Pp.set(b.x,b.h*b.s+ph,b.z);S.set(1,sh,1);SPIRES.setMatrixAt(idx,m4.compose(Pp,q,S));Pp.set(b.x,b.h*b.s+ph+sh,b.z);BEACONS.setMatrixAt(idx,m4.compose(Pp,q,ONE))});
 if(spireIdx.length){SPIRES.instanceMatrix.needsUpdate=true;BEACONS.instanceMatrix.needsUpdate=true}
 matrixReady=true;
}
commitBuildingMatrices();
for(let i=0;i<B.length;i++){const b=B[i];M.setColorAt(i,col.set(b.c).multiplyScalar(b.l).multiply(BK).lerp(AC,b.a*.5))}
M.instanceColor.needsUpdate=true;
function startScene(){if(!document.hidden&&!sceneFrame)sceneFrame=requestAnimationFrame(loop)}
function stopScene(){if(sceneFrame)cancelAnimationFrame(sceneFrame);sceneFrame=0;if(cueSyncFrame)cancelAnimationFrame(cueSyncFrame);cueSyncFrame=0;if(scrollStopTimer)clearTimeout(scrollStopTimer);scrollStopTimer=0;isUserScrolling=false;document.body.classList.remove('dashboard-scrolling')}
motionPreference.onchange=()=>{const wasReduced=red;theme();if(red&&!wasReduced){B.forEach(b=>{b.s=1;b.a=b.k==cur?1:0});anim=1;commitBuildingMatrices()}startScene()};
function loop(t){sceneFrame=0;if(document.hidden)return;if(!red)sceneFrame=requestAnimationFrame(loop);const dt=Math.min((t-t0)/1e3,.05);t0=t;
 const p=cl(scrollY/maxScroll,0,1),k=red?1:1-Math.exp(-dt*14);
 sp+=(p-sp)*k;sx+=(mx-sx)*k*.5;sy+=(my-sy)*k*.5;
 const a=path(sp),sw=red||isUserScrolling?0:.45;cam.position.set(a[0]+Math.sin(t/1700)*sw,a[1]+Math.sin(t/900)*sw,a[2]);LT.set(a[3]+sx*20,a[4]-sy*8,a[5]);cam.lookAt(LT);
 W.copy(LT).sub(cam.position);const hz=cl(50+50*(W.y/Math.hypot(W.x,W.z))/Math.tan(cam.fov*Math.PI/360),4,96);
 if(skyEl&&Math.abs(hz-lastHz)>=1){lastHz=hz;skyEl.style.setProperty('--hz',hz.toFixed(1))}
 let needCueSync=false;
 for(let i=0;i<sectionMeta.length;i++){const sm=sectionMeta[i],on=!!boot&&sp>=sm.at&&sp<sm.until;if(on!==sm.on){sm.on=on;sm.el.classList.toggle('on',on);sm.el.inert=!on;if(on&&!red)sm.counters.forEach(cnt);if(on)needCueSync=true}}
 if(needCueSync)scheduleCueSync();
 for(let i=0;i<stepButtons.length;i++){stepButtons[i].classList.toggle('on',sp>=ST[i][1]&&(i===stepButtons.length-1||sp<ST[i+1][1]))}
 const z=sp<.09?-1:Z.reduce((i,zz,j)=>Math.abs(zz[1]-sp)<Math.abs(Z[i][1]-sp)?j:i,0);if(z!==cur)setZone(z);
 if(anim>0){
  anim--;
  const ak=red?1:.14;
  for(let i=0;i<B.length;i++){const b=B[i];b.a+=((b.k==cur?1:0)-b.a)*ak;M.setColorAt(i,col.set(b.c).multiplyScalar(b.l).multiply(BK).lerp(AC,b.a*.5))}
  M.instanceColor.needsUpdate=true;
 }
 if(!red){CAR.upd(dt);ANI(t);tx.offset.y-=dt*.8}
 for(let i=0;i<LB.length;i++){
  const e=LB[i],ls=labelStates[i],zz=Z[i][3];
  W.set(zz[0],zz[1],zz[2]);const d=cam.position.distanceTo(W);V.copy(W).project(cam);
  const o=V.z>1||d<20?0:cl(1.25-d/250,0,1),oRound=Math.round(o*100)/100,active=oRound>.3;
  if(oRound<=0.01){
   if(ls.o!==0){ls.o=0;e.style.opacity='0'}
   if(ls.active){ls.active=false;e.style.pointerEvents='none';e.inert=true}
   continue;
  }
  const lx=Math.round((V.x*.5+.5)*viewW),ly=Math.round((-V.y*.5+.5)*viewH);
  if(lx!==ls.x||ly!==ls.y){ls.x=lx;ls.y=ly;e.style.transform=`translate3d(${lx}px,${ly}px,0) translate(-50%,-100%)`}
  if(oRound!==ls.o){ls.o=oRound;e.style.opacity=oRound}
  if(active!==ls.active){ls.active=active;e.style.pointerEvents=active?'auto':'none';e.inert=!active}
 }
 dome.position.copy(cam.position);skyM.uniforms.uTm.value=t/1e3;if(!red)wv.forEach(w=>w.offset.x+=dt*.05);rd.render(scene,cam)}
window.addEventListener('scroll',handleDashboardScroll,{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopScene();else startScene()});
addEventListener('pagehide',stopScene);
addEventListener('pageshow',startScene);
startScene();
return;
})();
