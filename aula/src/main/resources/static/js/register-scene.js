const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const K0=reducedMotion ? .05 : 1;
let K=K0;
const $=s=>document.querySelector(s);
const pendingWaits=new Set();
const activeMotions=new Set();
const card=$('#card');
let introSkipped=reducedMotion||document.hidden||!!card.querySelector('.server-message');
let resolveRegistration;
let submitting=false;
let deniedStampTimeout;
let invalidNoticeQueued=false;
const registrationResult=new Promise(resolve=>{resolveRegistration=resolve});
let cancelIntroTween=null;
let sceneFrameId=0;

const W=ms=>new Promise(resolve=>{
 if(introSkipped){resolve();return}
 let timer;
 const done=()=>{clearTimeout(timer);pendingWaits.delete(done);resolve()};
 pendingWaits.add(done);
 timer=setTimeout(done,ms*K);
});

let sd=11;
const R=()=>(sd=sd*16807%2147483647)/2147483647;
$('#stars').innerHTML=Array.from({length:90},()=>`<circle class="tw" cx="${R()*1920|0}" cy="${R()*560|0}" r="${(.6+R()*1.4).toFixed(1)}" style="animation-delay:${(R()*4).toFixed(1)}s" />`).join('');
const L=[];
function layer(id,f,html,to){
 $('#defs').insertAdjacentHTML('beforeend',`<g id="t${id}">${html}</g>`);
 (to||$('#layers')).insertAdjacentHTML('beforeend',`<g id="l${id}"><use href="#t${id}" /><use href="#t${id}" x="1920" /></g>`);
 L.push([$('#l'+id),f]);
}
let h='<path d="M150 780Q520 480 900 780Z" fill="var(--far)" opacity=".85" />';
for(let x=0;x<1920;){
 const w=Math.min(50+R()*70|0,1920-x),t=110+R()*190|0;
 h+=`<rect x="${x}" y="${780-t}" width="${w}" height="${t}" fill="var(--far)" />`;
 x+=w+(R()*8|0);
}
layer(1,.07,h);
h='';
for(let x=10;x<1830;){
 const w=Math.min(70+R()*60|0,1905-x),t=160+R()*220|0;
 h+=`<rect x="${x}" y="${830-t}" width="${w}" height="${t}" rx="3" fill="var(--mid)" />`;
 for(let y=830-t+16;y<800;y+=26)for(let c=10;c<w-14;c+=22)if(R()<.4)h+=`<rect x="${x+c}" y="${y}" width="9" height="13" fill="var(--win)" opacity=".85" />`;
 x+=w+(14+R()*30|0);
}
layer(2,.16,h);
h='<rect y="790" width="1920" height="80" fill="var(--wall)" />';
for(let x=0;x<1920;x+=38)h+=`<rect x="${x+6}" y="774" width="22" height="18" fill="var(--wall)" />`;
for(let x=60;x<1900;x+=150)h+=`<path d="M${x} 870v-40a16 16 0 0 1 32 0v40z" fill="#071326" /><circle cx="${x+16}" cy="818" r="5" fill="var(--win)" />`;
h+='<g transform="translate(1250 0)"><rect y="600" width="64" height="200" fill="var(--wall)" /><path d="M-6 602h76l-38-62z" fill="var(--mid)" /><circle cx="32" cy="652" r="17" fill="#e8d9a8" /><path d="M32 640v13h9" stroke="#1b2a41" stroke-width="2.4" fill="none" /></g>';
layer(3,.3,h);
h=`<rect y="848" width="1920" height="66" fill="var(--walk)" /><rect y="905" width="1920" height="9" fill="#2a3d63" /><rect y="914" width="1920" height="200" fill="var(--road)" /><rect y="930" width="1920" height="3" fill="#fff" opacity=".25" />`;
for(let x=0;x<1920;x+=240)h+=`<rect x="${x+40}" y="1022" width="120" height="9" rx="3" fill="#f5e6a8" opacity=".85" />`;
[120,520,1380,1740].forEach(x=>{
 const s=.85+R()*.3;
 h+=`<g transform="translate(${x} 885) scale(${s.toFixed(2)})"><path d="M0 0Q16 -90 0 -180" stroke="var(--trunk)" stroke-width="10" fill="none" />${[1,-1].map(d=>[-70,-35,0,35].map(a=>`<path transform="translate(0 -180) scale(${d} 1) rotate(${a})" d="M0 0Q50 -46 108 -4Q56 -24 0 0z" fill="var(--palm)" />`).join('')).join('')}</g>`;
});
[220,860,1500].forEach(x=>h+=`<ellipse cx="${x+40}" cy="885" rx="160" ry="22" fill="#ffd36b" style="opacity:calc(var(--lamp)*.35)" /><rect x="${x-4}" y="610" width="8" height="250" fill="#08122a" /><path d="M${x} 612h56" stroke="#08122a" stroke-width="7" /><circle cx="${x+56}" cy="622" r="80" fill="url(#gl)" style="opacity:var(--lamp)" /><circle cx="${x+56}" cy="622" r="9" fill="#fff3c4" />`);
layer(5,1,h);
layer(6,1.5,'<rect x="300" width="16" height="1080" fill="#050a18" opacity=".92" /><rect x="1210" width="16" height="1080" fill="#050a18" opacity=".92" />',$('#fg'));
$('#layers').appendChild($('#st'));
$('#scene').insertBefore($('#st'),$('#bus'));

const bus=$('#bus'),person=$('#pr'),D=3400,BX=330,XT=1500;
let pos=0,pv=0,wa=0,v=0,pvv=0,bt=0;
let sceneFrameActive=!introSkipped;
function fr(n,force=false){
 if(!sceneFrameActive&&!force)return;
 v=pos-pv;pv=pos;wa+=v/34*57.3;
 L.forEach(([g,f])=>g.setAttribute('transform',`translate(${-(pos*f%1920)})`));
 wheel1.setAttribute('transform',`rotate(${wa})`);
 wheel2.setAttribute('transform',`rotate(${wa})`);
 bt+=(Math.max(-1.4,Math.min(1.4,(pvv-v)*.5))-bt)*.12;pvv=v;
 busBody.setAttribute('transform',`translate(0 ${(Math.sin(n/85)*Math.min(1.6,v/5)).toFixed(2)}) rotate(${bt.toFixed(2)} 460 0)`);
 stopSign.setAttribute('transform',`translate(${XT+D-pos} 890)`);
 foreground.style.opacity=Math.min(1,v/5);
}
const wheel1=$('#w1'),wheel2=$('#w2'),busBody=$('#bb'),stopSign=$('#st'),foreground=$('#fg');
function startSceneFrames(){
 if(sceneFrameActive&&!document.hidden&&!sceneFrameId)sceneFrameId=requestAnimationFrame(renderSceneFrame);
}
function stopSceneFrames(){
 sceneFrameActive=false;
 if(sceneFrameId){cancelAnimationFrame(sceneFrameId);sceneFrameId=0}
}
function renderSceneFrame(n){
 sceneFrameId=0;
 if(!sceneFrameActive||document.hidden)return;
 fr(n);
 startSceneFrames();
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&!introSkipped){skipAnimation();return}
 if(document.hidden){
  if(sceneFrameId){cancelAnimationFrame(sceneFrameId);sceneFrameId=0}
 }else startSceneFrames();
});
const tw=(a,b,ms,e)=>new Promise(resolve=>{
 const start=performance.now();
 let frameId=0,settled=false;
 const finish=()=>{
  if(settled)return;
  settled=true;
  if(frameId)cancelAnimationFrame(frameId);
  if(cancelIntroTween===finish)cancelIntroTween=null;
  resolve();
 };
 cancelIntroTween=finish;
 (function frame(now){
  if(settled)return;
  const progress=Math.min(1,(now-start)/(ms*K));
  pos=a+(b-a)*e(progress);
  if(progress<1)frameId=requestAnimationFrame(frame);else finish();
 })(start);
});
const tf=(x,y,s)=>`translate(${x}px,${y}px) scale(${s},${Math.abs(s)})`;
const T=(x,y,s,r)=>`translate(calc(-50% + ${x}px),calc(-50% + ${y}px)) scale(${s}) rotate(${r}deg)`;
const put=(el,x,y,s)=>{el._t={x,y,s};el.style.transform=tf(x,y,s)};
const play=(el,keyframes,options)=>new Promise(resolve=>{
 const animation=el.animate(keyframes,options);
 activeMotions.add(animation);
 const settle=()=>{activeMotions.delete(animation);resolve(animation)};
 animation.addEventListener('finish',settle,{once:true});
 animation.addEventListener('cancel',settle,{once:true});
});
const mv=async(el,x,y,s,ms,e='ease-in-out')=>{
 const o=el._t,a0=Math.sign(s)*Math.abs(o.s);
 el.style.transform=tf(o.x,o.y,a0);
 const animation=await play(el,{transform:[tf(o.x,o.y,a0),tf(x,y,s)]},{duration:ms*K,easing:e,fill:'forwards'});
 if(animation.playState==='finished'){
  el.style.transform=tf(x,y,s);
  animation.cancel();
  el._t={x,y,s};
 }
};
const cardPosition=(x,y,s,r)=>T(x,y,s,r);
const waitForIntro=async promise=>{await promise;return !introSkipped};
function showCard(){
 $('#skip').hidden=true;
 card.style.visibility='visible';
 card.style.opacity='1';
 card.style.transform=cardPosition(0,0,1,0);
 document.body.classList.add('focus');
 $('#nombres').focus({preventScroll:true});
}
function stopSceneIntro(){
 if(cancelIntroTween){cancelIntroTween();cancelIntroTween=null}
 if(!introSkipped){
  introSkipped=true;
  K=.01;
  pendingWaits.forEach(resume=>resume());
  activeMotions.forEach(animation=>{
   if(animation.playState==='running'||animation.playState==='paused')animation.cancel();
  });
 }
 $('#skip').hidden=true;
 pos=D;pv=D;pvv=0;v=0;bt=0;
 bus.classList.add('open');
 put(person,BX+425,968,.74);
 person.style.opacity=1;
 $('#armF').classList.add('up');
 $('#mini').setAttribute('opacity',1);
 stopSceneFrames();
 fr(performance.now(),true);
 card.style.visibility='visible';
 card.style.opacity='1';
 card.style.transform=cardPosition(0,0,1,0);
 document.body.classList.add('focus');
}
function skipAnimation(){
 stopSceneIntro();
 showCard();
}
async function playSceneIntro(){
 await waitForIntro(tw(0,D,5600,e=>1-Math.pow(1-e,3)));
 if(introSkipped)return;
 bus.classList.add('open');
 if(!await waitForIntro(W(800)))return;
 put(person,BX+425,968,.74);
 person.style.opacity=1;
 if(!await waitForIntro(W(300)))return;
 person.classList.add('walk');
 await waitForIntro(mv(person,XT-190,890,.66,2600,'linear'));
 if(introSkipped)return;
 person.classList.remove('walk');
 if(!await waitForIntro(W(400)))return;
 $('#armF').classList.add('up');
 $('#mini').setAttribute('opacity',1);
 stopSceneFrames();
 fr(performance.now(),true);
}
async function revealCard(){
 card.style.visibility='visible';
 const entry=await play(card,[{transform:cardPosition(0,18,.96,0),opacity:0},{transform:cardPosition(0,0,1,0),opacity:1}],{duration:850*K,easing:'cubic-bezier(.2,.85,.25,1)',fill:'forwards'});
 if(introSkipped)return;
 card.style.transform=cardPosition(0,0,1,0);
 card.style.opacity='1';
 entry.cancel();
 showCard();
}
async function completeRegistration(destination){
 sceneFrameActive=true;
 startSceneFrames();
 K=Math.min(K0,.04);
 const stamp=$('#stamp');
 window.clearTimeout(deniedStampTimeout);
 stamp.classList.remove('stamp--denied');
 stamp.textContent='APROBADO';
 await play(stamp,[{opacity:0,transform:'scale(2.4) rotate(-30deg)'},{opacity:.92,transform:'scale(1) rotate(-12deg)'}],{duration:420,easing:'cubic-bezier(.3,1.4,.5,1)',fill:'forwards'});
 await new Promise(resolve=>window.setTimeout(resolve,1800));
 const hand=$('#hand').getBoundingClientRect();
 const hx=hand.x+hand.width/2,hy=hand.y+hand.height/2,cx=innerWidth/2,cy=innerHeight/2;
 await play(card,[{transform:cardPosition(0,0,1,0),opacity:1},{transform:cardPosition(hx-cx,hy-cy,.04,16),opacity:.3}],{duration:950*K,easing:'cubic-bezier(.6,0,.9,.4)',fill:'forwards'});
 card.style.visibility='hidden';
 document.body.classList.remove('focus');
 $('#mini').setAttribute('opacity',1);
 await W(500);
 $('#armF').classList.remove('up');
 $('#mini').setAttribute('opacity',0);
 await W(400);
 person.classList.add('walk');
 await mv(person,BX+432,892,-.66,2300,'linear');
 person.classList.remove('walk');
 await mv(person,BX+425,968,-.74,700);
 await play(person,[{opacity:1},{opacity:0}],{duration:450*K,fill:'forwards'});
 bus.classList.remove('open');
 $('#hd').setAttribute('opacity',.9);
 await W(900);
 await tw(pos,pos+4600,4600,e=>e*e*e);
 $('#out').style.opacity=1;
 await W(900);
 stopSceneFrames();
 window.location.assign(destination);
}
async function finishRegistration(destination){
 if(document.visibilityState==='hidden'||reducedMotion){
  window.location.assign(destination);
  return;
 }
 const navigate=()=>{stopSceneFrames();window.location.assign(destination)};
 const navigationTimeout=window.setTimeout(navigate,4000);
 const navigateWhenHidden=()=>{
  if(document.visibilityState==='hidden')navigate();
 };
 document.addEventListener('visibilitychange',navigateWhenHidden);
 try{
  await completeRegistration(destination);
 }catch(error){
  console.error('El registro se confirmó, pero falló la animación de salida.',error);
  navigate();
 }finally{
  window.clearTimeout(navigationTimeout);
  document.removeEventListener('visibilitychange',navigateWhenHidden);
 }
}
async function run(){
 put(bus,BX,985,1);
 put(person,0,0,.7);
 person.style.opacity=0;
 if(sceneFrameActive)startSceneFrames();
 else fr(performance.now(),true);
 if(introSkipped)showCard();
 else{
  playSceneIntro().catch(error=>console.error('No se pudo reproducir la escena de registro.',error));
  await W(900);
  if(introSkipped)showCard();
  else await revealCard();
 }
 const destination=await registrationResult;
 stopSceneIntro();
 await finishRegistration(destination);
}

const form=$('#registroForm'),err=$('#err'),btn=form.querySelector('.go');
$('#no').textContent=String(1000+R()*8999|0);
const fail=message=>{
 err.textContent=message;
 if(!reducedMotion)play(card,{translate:['0','-9px','9px','-6px','0']},{duration:380,easing:'ease-out'});
};
const deny=message=>{
 fail(message);
 const stamp=$('#stamp');
 window.clearTimeout(deniedStampTimeout);
 stamp.classList.remove('stamp--denied');
 void stamp.offsetWidth;
 stamp.textContent='DENEGADO';
 stamp.classList.add('stamp--denied');
 deniedStampTimeout=window.setTimeout(()=>stamp.classList.remove('stamp--denied'),1400);
};
form.addEventListener('invalid',()=>{
 if(invalidNoticeQueued)return;
 invalidNoticeQueued=true;
 deny('Completa los campos obligatorios y corrige los datos marcados.');
 window.setTimeout(()=>{invalidNoticeQueued=false},0);
},true);
const resetRegisterFormState=()=>{
 submitting=false;
 btn.disabled=false;
 btn.classList.remove('is-loading');
 btn.textContent='Crear mi cuenta';
 form.setAttribute('aria-busy','false');
};
window.addEventListener('pageshow',event=>{if(event.persisted||submitting)resetRegisterFormState();});
form.addEventListener('submit',async event=>{
 event.preventDefault();
 if(submitting)return;
 err.textContent='';
 stopSceneIntro();
 if($('#password').value!==$('#passwordConfirm').value){
  deny('Las contraseñas no coinciden.');
  $('#passwordConfirm').focus();
  return;
 }
 if(!$('#terminos').checked){
  deny('Acepta los términos y la política de privacidad para continuar.');
  $('#terminos').focus();
  return;
 }
 if(!$('#mayorEdad').checked){
  deny('Confirma que tienes 18 años o más para continuar.');
  $('#mayorEdad').focus();
  return;
 }
 const body=new URLSearchParams();
 for(const [key,value] of new FormData(form))if(typeof value==='string')body.append(key,value);
 submitting=true;
 btn.disabled=true;
 btn.classList.add('is-loading');
 btn.textContent='Creando tu cuenta…';
 form.setAttribute('aria-busy','true');
 try{
  const response=await fetch(form.action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body});
  const destination=new URL(response.url,window.location.href);
  if(destination.origin!==window.location.origin)throw new Error('El servidor devolvió un destino externo.');
  if(destination.searchParams.has('error')||destination.searchParams.has('rateLimited')){
   resetRegisterFormState();
   deny(destination.searchParams.has('rateLimited')
    ?'Se alcanzó el límite de intentos. Espera un minuto antes de volver a intentarlo.'
    :'Revisa los datos ingresados y vuelve a intentarlo.');
   return;
  }
  const registrationPath=new URL(form.action,window.location.href).pathname;
  const applicationPath=registrationPath.replace(/\/registro\/?$/,'');
  const successPath=`${applicationPath}/inicio-de-sesion-mejorado`;
  if(response.redirected&&destination.pathname===successPath&&destination.searchParams.has('registrado')){
   btn.textContent='Cuenta creada, preparando acceso…';
   resolveRegistration(destination.href);
   return;
  }
  if(response.redirected&&destination.pathname!==successPath){
   window.location.assign(destination.href);
   return;
  }
  const responseHtml=await response.text();
  const responseDocument=new DOMParser().parseFromString(responseHtml,'text/html');
  const serverMessage=responseDocument.querySelector('.server-message, .alert[role="alert"]')?.textContent.trim();
  const updatedLegalVersion=responseDocument.querySelector('input[name="legalVersion"]')?.value;
  const legalVersionInput=form.querySelector('input[name="legalVersion"]');
  if(updatedLegalVersion&&legalVersionInput&&updatedLegalVersion!==legalVersionInput.value){
   legalVersionInput.value=updatedLegalVersion;
   $('#terminos').checked=false;
  }
  if(!response.ok)console.error('El servidor rechazó el registro.',response.status);
  resetRegisterFormState();
  deny(serverMessage||'No se pudo completar el registro. Revisa tus datos e inténtalo de nuevo.');
 }catch(error){
  console.error('No se pudo completar el registro.',error);
  resetRegisterFormState();
  deny('No se pudo completar el registro. Inténtalo de nuevo.');
 }
});
document.querySelectorAll('[data-password-toggle]').forEach(button=>button.addEventListener('click',()=>{
 const password=document.getElementById(button.getAttribute('aria-controls'));
 const visible=password.type==='password';
 password.type=visible?'text':'password';
 button.setAttribute('aria-pressed',String(visible));
 button.setAttribute('aria-label',visible?button.dataset.hideLabel:button.dataset.showLabel);
 button.setAttribute('title',visible?button.dataset.hideLabel:button.dataset.showLabel);
}));
$('#skip').addEventListener('click',skipAnimation);
run();
