import * as THREE from 'three';
import {gsap} from 'gsap';
import './style.css';
import {levels,newBall,step,RADIUS} from './physics.js';

const $=id=>document.getElementById(id);
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let state='ready',levelIndex=0,ball=newBall(levels[0]),elapsed=0,attempts=0,collected=new Set(),keys=new Set(),input={x:0,y:0};
let controlMode='keyboard',socket=null,board=null,boardAt=0,zero={x:0,y:0},calibration=[],calibrating=false,sensitivity=1,muted=false,audio,rollOsc,rollGain,lastImpact=0;
let accumulator=0,last=performance.now(),scene,renderer,camera,table,ballMesh,goalMesh,ringMeshes=[],particles=[];
const timeText=n=>`${String(Math.floor(n/60)).padStart(2,'0')}:${(n%60).toFixed(2).padStart(5,'0')}`;
function best(){try{return Number(localStorage.getItem(`schieflage-best-${levelIndex}`))||0;}catch{return 0;}}
function updateBest(){$('best').textContent=best()?timeText(best()):'—';}
function saveBest(){try{if(!best()||elapsed<best())localStorage.setItem(`schieflage-best-${levelIndex}`,elapsed);}catch{}updateBest();}

function initAudio(){
  if(audio){audio.resume();return;}
  try{audio=new AudioContext();rollOsc=audio.createOscillator();rollGain=audio.createGain();rollOsc.type='triangle';rollOsc.frequency.value=55;rollGain.gain.value=0;rollOsc.connect(rollGain).connect(audio.destination);rollOsc.start();}catch{}
}
function tone(freq,duration=.12,type='sine',volume=.1,delay=0,end=freq){
  if(!audio||muted)return;const t=audio.currentTime+delay,o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+duration);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(volume,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+duration+.01);
}
function sound(name){
  if(name==='ring')[660,880,1320].forEach((f,i)=>tone(f,.2,'sine',.09,i*.065));
  if(name==='win')[523,659,784,1047,1319].forEach((f,i)=>tone(f,.45,'triangle',.13,i*.12));
  if(name==='fall'){tone(350,.65,'sine',.2,0,45);[0,.21,.42,.63].forEach((d,i)=>tone(240+i%2*100,.17,'triangle',.13,.7+d,130));}
  if(name==='start')[330,440,660].forEach((f,i)=>tone(f,.18,'sine',.1,i*.07));
}

function material(color,extra={}){return new THREE.MeshStandardMaterial({color,roughness:.65,...extra});}
function mesh(geo,mat,parent=table){const m=new THREE.Mesh(geo,mat);parent.add(m);return m;}
function woodTexture(){
  const c=document.createElement('canvas');c.width=512;c.height=512;const ctx=c.getContext('2d');ctx.fillStyle='#bc8e52';ctx.fillRect(0,0,512,512);
  for(let i=0;i<1300;i++){const y=Math.random()*512;ctx.strokeStyle=`rgba(64,35,12,${Math.random()*.075})`;ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(150,y+Math.random()*9,350,y-8,512,y);ctx.stroke();}
  const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}
function initScene(){
  scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(42,1,.1,100);camera.position.set(0,12,10.5);camera.lookAt(0,0,0);
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});}catch{showOverlay('3D nicht verfügbar','Aktiviere WebGL 2 im Browser. Auf dem Raspberry Pi wird ein aktueller Chromium mit Grafikbeschleunigung benötigt.','Erneut versuchen','BROWSER PRÜFEN');$('start').onclick=()=>location.reload();$('pause').disabled=true;$('restart').disabled=true;return false;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;$('scene').append(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xfff8d3,0x243b2b,3));const sun=new THREE.DirectionalLight(0xffedc4,4);sun.position.set(-5,12,7);scene.add(sun);const rim=new THREE.DirectionalLight(0xbde9b5,2);rim.position.set(5,2,-5);scene.add(rim);
  table=new THREE.Group();scene.add(table);
  const ground=mesh(new THREE.CircleGeometry(7.7,64),new THREE.MeshBasicMaterial({color:0x101e17,transparent:true,opacity:.35}),scene);ground.rotation.x=-Math.PI/2;ground.position.y=-1;
  buildBoard();new ResizeObserver(resize).observe($('scene'));resize();return true;
}
function disposeTree(root){root.traverse(o=>{o.geometry?.dispose();if(o.material){const list=Array.isArray(o.material)?o.material:[o.material];for(const m of list){m.map?.dispose();m.dispose();}}});}
function buildBoard(){
  gsap.killTweensOf(table.rotation);for(const child of [...table.children]){disposeTree(child);table.remove(child);}for(const p of particles){disposeTree(p);scene.remove(p);}particles=[];ringMeshes=[];
  table.rotation.set(0,0,0);const level=levels[levelIndex],wood=material(0xffffff,{map:woodTexture()}),edge=material(0x5d452d),brass=material(0xd6ac59,{metalness:.7,roughness:.35});
  // Extruded surface with actual cut-outs: the ball disappears through geometry.
  const shape=new THREE.Shape();shape.moveTo(-4.8,-4.8);shape.lineTo(4.8,-4.8);shape.lineTo(4.8,4.8);shape.lineTo(-4.8,4.8);shape.closePath();
  for(const [x,z,r] of level.holes){const hole=new THREE.Path();hole.absarc(x,-z,r,0,Math.PI*2,true);shape.holes.push(hole);}
  const surface=mesh(new THREE.ExtrudeGeometry(shape,{depth:.28,bevelEnabled:false,curveSegments:32}),wood);surface.rotation.x=-Math.PI/2;surface.position.y=-.28;
  for(const [x,z,r] of level.holes){const lip=mesh(new THREE.TorusGeometry(r,.025,8,48),brass);lip.rotation.x=Math.PI/2;lip.position.set(x,.012,z);const well=mesh(new THREE.CylinderGeometry(r*.99,r*.99,.5,32,1,true),material(0x1b1711,{side:THREE.DoubleSide}));well.position.set(x,-.3,z);}
  for(const [x,z,w,h] of [[0,-4.85,10,.22],[0,4.85,10,.22],[-4.85,0,.22,9.5],[4.85,0,.22,9.5]]){const m=mesh(new THREE.BoxGeometry(w,.4,h),edge);m.position.set(x,.04,z);}
  for(const [x,z,w,h] of level.walls){const m=mesh(new THREE.BoxGeometry(w,.35,h),edge);m.position.set(x,.175,z);const cap=mesh(new THREE.BoxGeometry(w,.025,h),brass);cap.position.set(x,.36,z);}
  for(const x of [-4.6,4.6])for(const z of [-4.6,4.6]){const screw=mesh(new THREE.CylinderGeometry(.065,.065,.025,12),brass);screw.position.set(x,.015,z);}
  const start=mesh(new THREE.RingGeometry(.42,.46,48),material(0xfff4d0));start.rotation.x=-Math.PI/2;start.position.set(level.start[0],.025,level.start[1]);
  goalMesh=mesh(new THREE.TorusGeometry(.48,.07,10,48),material(0xc3ee75,{emissive:0x8aac42,emissiveIntensity:.5}));goalMesh.rotation.x=Math.PI/2;goalMesh.position.set(level.goal[0],.09,level.goal[1]);
  for(const [x,z] of level.rings){const m=mesh(new THREE.TorusGeometry(.25,.055,10,32),material(0xffdc75,{metalness:.65,emissive:0x5c3800,emissiveIntensity:.4}));m.position.set(x,.43,z);ringMeshes.push(m);}
  ballMesh=mesh(new THREE.SphereGeometry(RADIUS,32,24),material(0xe4f0e5,{metalness:.8,roughness:.16}));
  const stripe=mesh(new THREE.TorusGeometry(RADIUS*.995,.014,6,40),material(0x527367),ballMesh);stripe.rotation.y=Math.PI/2;
  resetBall();
}
function resize(){if(!renderer)return;const {width,height}=$('scene').getBoundingClientRect();camera.aspect=width/height;camera.position.set(0,width<500?15:12,width<500?12:10.5);camera.lookAt(0,0,0);camera.updateProjectionMatrix();renderer.setSize(width,height);}
function resetBall(){ball=newBall(levels[levelIndex]);if(ballMesh){gsap.killTweensOf(ballMesh.position);gsap.killTweensOf(ballMesh.scale);ballMesh.position.set(ball.x,RADIUS,ball.z);ballMesh.scale.setScalar(1);ballMesh.rotation.set(0,0,0);}collected.clear();ringMeshes.forEach(m=>{m.visible=true;gsap.killTweensOf(m.scale);m.scale.setScalar(1);});elapsed=0;accumulator=0;$('time').textContent=timeText(0);$('rings').textContent='0 / 3';}
function burst(x,z,color,count=30){if(reduce)return;for(let i=0;i<count;i++){const m=mesh(new THREE.IcosahedronGeometry(.035+Math.random()*.04),material(color,{emissive:color,emissiveIntensity:.4}),scene);const position=new THREE.Vector3(x,.3,z).applyMatrix4(table.matrixWorld);m.position.copy(position);m.userData={vx:(Math.random()-.5)*3,vy:1+Math.random()*3,vz:(Math.random()-.5)*3,life:1.2};particles.push(m);}}
function showOverlay(title,text,button,kicker){$('result-title').textContent=title;$('result-text').textContent=text;$('start').textContent=button;$('result-kicker').textContent=kicker;$('overlay').hidden=false;gsap.fromTo('.result-card',{opacity:0,y:reduce?0:15},{opacity:1,y:0,duration:reduce?0:.35});}
function start(){if(!renderer||!canUseControl())return;initAudio();gsap.killTweensOf($('mascot'));$('mascot').hidden=true;if(state==='won'&&levelIndex<levels.length-1){levelIndex++;$('level').value=String(levelIndex);buildBoard();updateBest();}resetBall();attempts++;$('attempts').textContent=attempts;state='playing';$('overlay').hidden=true;$('pause').textContent='Pause';$('status').textContent='SAMMLE 3 RINGE · ERREICHE DAS ZIEL';sound('start');}
function lose(hole){state='falling';sound('fall');$('status').textContent='DAS WAR WOHL ZU SCHIEF.';burst(ball.x,ball.z,0xe8c177,18);gsap.to(ballMesh.position,{x:hole[0],z:hole[1],y:-1.6,duration:.65,ease:'power2.in'});gsap.to(ballMesh.scale,{x:.1,y:.1,z:.1,duration:.65});setTimeout(()=>{if(state!=='falling')return;state='lost';$('mascot').hidden=false;showOverlay('Tja. Reingefallen.',`${collected.size} von 3 Ringen · ${timeText(elapsed)}. Der kleine Spötter hat gut lachen. Du bekommst eine neue Chance.`,'Noch eine Runde ↻','DAS LOCH HAT GEWONNEN');if(!reduce)gsap.fromTo($('mascot'),{rotation:-8,y:0},{rotation:8,y:-8,duration:.18,repeat:7,yoyo:true,ease:'sine.inOut'});},700);}
function win(){state='won';saveBest();sound('win');burst(ball.x,ball.z,0xe8f58c,85);$('status').textContent='SAUBER BALANCIERT!';$('mascot').hidden=true;showOverlay('Voll im Gleichgewicht.',`Alle Ringe. Keine Löcher. ${timeText(elapsed)}. ${levelIndex===2?'Alle drei Parcours sind geschafft!':'Bereit für etwas mehr Schieflage?'}`,levelIndex<2?'Nächster Parcours ↗':'Noch einmal spielen ↻','ZIEL ERREICHT');}
function pause(){if(state==='playing'){state='paused';$('pause').textContent='Fortsetzen';showOverlay('Kurz durchatmen.','Die Kugel wartet auf dich. Dein Lauf geht gleich weiter.','Weiter geht’s','PAUSE');}else if(state==='paused'&&canUseControl()){state='playing';$('overlay').hidden=true;$('pause').textContent='Pause';}}
function boardReady(){return board&&board.weight>=5&&performance.now()-boardAt<=1200;}
function updateControl(){
  const isBoard=controlMode==='board';
  $('source').textContent=isBoard?'WII BOARD':'TASTATUR';
  $('control-keyboard').setAttribute('aria-pressed',String(!isBoard));
  $('control-board').setAttribute('aria-pressed',String(isBoard));
  $('calibrate').disabled=!isBoard||!boardReady();
  document.querySelectorAll('[data-dir]').forEach(button=>{button.disabled=isBoard;});
  $('control-message').textContent=isBoard?(boardReady()?'Balance Board ausgewählt. Zum Start mittig stehen und kalibrieren.':'Balance Board ausgewählt. Bitte verbinden und darauf stellen.'):'Pfeiltasten oder WASD. Auf dem Handy: Steuerkreuz.';
}
function canUseControl(){
  if(controlMode!=='board')return true;
  if(boardReady()&&!calibrating)return true;
  const message=calibrating?'Bitte warten, bis die Kalibrierung abgeschlossen ist.':'Bitte das Balance Board verbinden und darauf stellen oder auf Tastatur wechseln.';
  $('control-message').textContent=message;
  if(!$('overlay').hidden)$('result-text').textContent=message;
  return false;
}
function setControl(mode){
  if(controlMode===mode)return;
  controlMode=mode;keys.clear();input={x:0,y:0};ball.vx=0;ball.vz=0;calibrating=false;calibration=[];
  if(state==='playing')pause();
  updateControl();
  if(state==='paused')$('result-text').textContent=mode==='keyboard'?'Tastatur ausgewählt. Setze deinen Lauf mit den Pfeiltasten oder WASD fort.':boardReady()?'Balance Board ausgewählt. Kalibriere bei Bedarf und setze deinen Lauf fort.':'Balance Board ausgewählt. Bitte verbinden und darauf stellen oder zurück zur Tastatur wechseln.';
}
function boardLost(message){board=null;calibrating=false;calibration=[];updateControl();$('board-message').textContent=message;if(controlMode==='board'&&state==='playing'){input={x:0,y:0};pause();$('result-text').textContent='Board-Signal verloren. Prüfe die Verbindung oder wähle Tastatur, um weiterzuspielen.';}}
function connect(){
  if(socket){socket.close();socket=null;boardLost('Board getrennt. Mit ↗ erneut verbinden.');$('connect').textContent='↗';return;}
  let url;try{url=new URL($('bridge').value);if(!['ws:','wss:'].includes(url.protocol))throw Error();}catch{$('board-message').textContent='Bitte eine gültige ws:// oder wss:// Adresse eingeben.';return;}
  const ws=new WebSocket(url);socket=ws;$('board-message').textContent='Verbinde mit Board-Brücke …';
  ws.onopen=()=>{$('connect').textContent='×';$('board-message').textContent='Brücke verbunden. Warte auf Board-Daten …';};
  ws.onmessage=e=>{if(socket!==ws)return;try{const data=JSON.parse(e.data);if(data.type!=='balance'||![data.x,data.y,data.weight].every(Number.isFinite))return;if(data.connected===false){boardLost('Board nicht verfügbar. Bluetooth-Verbindung prüfen.');return;}board={x:Math.max(-1,Math.min(1,data.x)),y:Math.max(-1,Math.min(1,data.y)),weight:data.weight};boardAt=performance.now();updateControl();if(data.weight<5){if(controlMode==='board'&&state==='playing'){input={x:0,y:0};pause();$('result-text').textContent='Bitte wieder auf das Balance Board stellen oder Tastatur auswählen.';}return;}if(calibrating){calibration.push({...board});if(calibration.length>=60){zero={x:calibration.reduce((s,v)=>s+v.x,0)/calibration.length,y:calibration.reduce((s,v)=>s+v.y,0)/calibration.length};calibrating=false;$('board-message').textContent='Kalibriert. Leicht nach vorn, hinten, links oder rechts lehnen.';}}else $('board-message').textContent=`Board verbunden · ${data.weight.toFixed(1)} kg${data.demo?' · SIMULATION':''}`;}catch{/* Ignore malformed messages. */}};
  ws.onerror=()=>{if(socket===ws)$('board-message').textContent='Verbindung fehlgeschlagen. Läuft die Board-Brücke?';};
  ws.onclose=()=>{if(socket!==ws)return;socket=null;$('connect').textContent='↗';boardLost('Verbindung getrennt. Mit ↗ erneut verbinden.');};
}
function getInput(dt){
  let x=0,y=0;
  if(board&&performance.now()-boardAt>1200)boardLost('Kein aktuelles Board-Signal. Bitte neu verbinden.');
  if(controlMode==='board'){if(boardReady()&&!calibrating){x=(board.x-zero.x)*3;y=(board.y-zero.y)*3;}}else{x=Number(keys.has('right'))-Number(keys.has('left'));y=Number(keys.has('down'))-Number(keys.has('up'));}
  if($('invert-x').checked)x=-x;if($('invert-y').checked)y=-y;
  const dead=v=>Math.abs(v)<.055?0:v;
  const smoothing=1-Math.exp(-9*dt);input.x+=(Math.max(-1,Math.min(1,dead(x)*sensitivity))-input.x)*smoothing;input.y+=(Math.max(-1,Math.min(1,dead(y)*sensitivity))-input.y)*smoothing;
  $('balance-dot').style.left=`${50+input.x*40}%`;$('balance-dot').style.top=`${50+input.y*40}%`;
}
function tick(now){
  requestAnimationFrame(tick);const dt=Math.min((now-last)/1000,.05);last=now;getInput(dt);
  if(!renderer)return;
  if(state==='playing'){
    accumulator+=dt;while(accumulator>=1/120&&state==='playing'){const result=step(ball,input,levels[levelIndex],1/120);elapsed+=1/120;accumulator-=1/120;if(result.impact>.7&&now-lastImpact>180){tone(100+result.impact*50,.07,'triangle',.065);lastImpact=now;}if(result.hole){lose(result.hole);break;}
      levels[levelIndex].rings.forEach(([x,z],i)=>{if(!collected.has(i)&&Math.hypot(ball.x-x,ball.z-z)<.48){collected.add(i);ringMeshes[i].visible=false;$('rings').textContent=`${collected.size} / 3`;sound('ring');burst(x,z,0xffd675);if(collected.size===3)$('status').textContent='ALLE RINGE · JETZT INS GRÜNE ZIEL';}});
      const [gx,gz]=levels[levelIndex].goal;if(collected.size===3&&Math.hypot(ball.x-gx,ball.z-gz)<.45)win();
    }
    if(state!=='falling'){ballMesh.position.set(ball.x,RADIUS,ball.z);ballMesh.rotation.x+=ball.vz*dt/RADIUS;ballMesh.rotation.z-=ball.vx*dt/RADIUS;}
    $('time').textContent=timeText(elapsed);
  }
  if(rollGain){const speed=state==='playing'&&!muted?Math.hypot(ball.vx,ball.vz):0;rollGain.gain.setTargetAtTime(speed*.009,audio.currentTime,.08);rollOsc.frequency.setTargetAtTime(45+speed*30,audio.currentTime,.1);}
  const targetX=reduce?0:(state==='playing'?input.y*.095:0),targetZ=reduce?0:(state==='playing'?-input.x*.095:0);table.rotation.x+=(targetX-table.rotation.x)*Math.min(1,dt*8);table.rotation.z+=(targetZ-table.rotation.z)*Math.min(1,dt*8);
  ringMeshes.forEach((m,i)=>{if(!reduce&&state==='playing'){m.rotation.y+=dt*1.6;m.position.y=.43+Math.sin(now*.002+i)*.07;}});goalMesh.material.emissiveIntensity=collected.size===3?.8:.18;
  for(let i=particles.length-1;i>=0;i--){const p=particles[i],v=p.userData;v.life-=dt;v.vy-=5*dt;p.position.x+=v.vx*dt;p.position.y+=v.vy*dt;p.position.z+=v.vz*dt;p.scale.setScalar(Math.max(0,v.life/1.2));if(v.life<=0){scene.remove(p);disposeTree(p);particles.splice(i,1);}}
  renderer.render(scene,camera);
}
const keyMap={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right'};
window.addEventListener('keydown',e=>{if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.target.closest('button')&&['Space','Enter'].includes(e.code))return;if(keyMap[e.code]){e.preventDefault();keys.add(keyMap[e.code]);}if(e.code==='Space'){e.preventDefault();if(!e.repeat)pause();}if(e.code==='KeyR'&&!e.repeat)start();});
window.addEventListener('keyup',e=>{if(keyMap[e.code])keys.delete(keyMap[e.code]);});
window.addEventListener('blur',()=>{keys.clear();if(state==='playing')pause();});document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='playing')pause();});
document.querySelectorAll('[data-dir]').forEach(button=>{button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);keys.add(button.dataset.dir);});for(const name of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(name,()=>keys.delete(button.dataset.dir));});
$('start').onclick=()=>state==='paused'?pause():start();$('restart').onclick=start;$('pause').onclick=pause;$('connect').onclick=connect;
$('sound').onclick=()=>{initAudio();muted=!muted;$('sound').textContent=muted?'Ton aus':'Ton an';$('sound').setAttribute('aria-pressed',String(!muted));};
$('sensitivity').oninput=e=>{sensitivity=Number(e.target.value);$('sensitivity-value').textContent=`${sensitivity.toFixed(1)}×`;};
$('control-keyboard').onclick=()=>setControl('keyboard');$('control-board').onclick=()=>setControl('board');
$('calibrate').onclick=()=>{if(controlMode!=='board'||!boardReady()){$('board-message').textContent='Zum Kalibrieren Balance Board auswählen, verbinden und mittig darauf stehen.';return;}if(state==='playing')pause();calibrating=true;calibration=[];$('board-message').textContent='Ruhig in der Mitte stehen … 60 Messungen werden gemittelt.';};
$('level').onchange=e=>{levelIndex=Number(e.target.value);state='ready';$('mascot').hidden=true;gsap.killTweensOf($('mascot'));if(renderer)buildBoard();resetBall();updateBest();$('pause').textContent='Pause';showOverlay('Neuer Parcours.',levels[levelIndex].name+' — sammle alle drei Ringe und rolle ins Ziel.','Los geht’s ↗','DEINE NÄCHSTE HERAUSFORDERUNG');};
updateBest();initScene();requestAnimationFrame(tick);
