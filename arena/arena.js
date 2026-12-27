// PIM Tennis Arena, explorable 3D model.
// arena.glb is the model (metres, x = east, -z = north); light/*.jpg is light worked out in advance.
import * as THREE from 'three';
import {OrbitControls} from './lib/OrbitControls.js';
import {GLTFLoader} from './lib/GLTFLoader.js';

const $=id=>document.getElementById(id), canvas=$('view'), Q=new URLSearchParams(location.search);
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches, touch=matchMedia('(pointer:coarse)').matches;
const V=(east,north,up)=>new THREE.Vector3(east,up,-north);

// ---- renderer
let renderer;
try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})}
catch(e){$('load').innerHTML='<p>This browser cannot show 3D. Try a recent Chrome or Safari.</p>';throw e}
renderer.setPixelRatio(Math.min(devicePixelRatio,touch?1.75:2));
renderer.toneMapping=THREE.NeutralToneMapping;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(50,1,.08,600), pmrem=new THREE.PMREMGenerator(renderer);
const aniso=Math.min(8,renderer.capabilities.getMaxAnisotropy());

// ---- times of day
const TIMES={
  day:{name:'Day',sun:V(-.42,.52,.80),sunCol:'#fff3df',sunI:3.1,zen:'#4581c0',hor:'#d3dfe8',glow:'#ffffff',glowI:.25,cloud:.5,cloudCol:'#ffffff',shade:'#b9c6d6',kind:0,env:1.55,exp:1.5,fog:'#cfd8dc',fogD:.0006},
  sunrise:{name:'Sunrise',sun:V(.90,-.40,.235),sunCol:'#ffbe7d',sunI:3.4,zen:'#5a86b8',hor:'#f3cf9a',glow:'#ffd48a',glowI:1.1,cloud:.62,cloudCol:'#ffe3b0',shade:'#8c97a8',kind:1,env:1.05,exp:1.35,fog:'#d9c3a4',fogD:.0009},
  night:{name:'Night',sun:V(-.3,.4,.85),sunCol:'#8fb0ff',sunI:.12,zen:'#050a16',hor:'#111c30',glow:'#223250',glowI:.1,cloud:.25,cloudCol:'#18233a',shade:'#0b1220',kind:2,env:1,exp:1.15,fog:'#0a1220',fogD:.0025},
};
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,toneMapped:false,
  uniforms:{zen:{value:new THREE.Color},hor:{value:new THREE.Color},glow:{value:new THREE.Color},cc:{value:new THREE.Color},cs:{value:new THREE.Color},sun:{value:new THREE.Vector3},glowI:{value:0},cloud:{value:0},kind:{value:0}},
  vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec3 d;uniform vec3 zen,hor,glow,cc,cs,sun;uniform float glowI,cloud,kind;
  float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<7;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
  void main(){vec3 r=normalize(d);float y=max(r.y,0.),sd=max(dot(r,sun),0.);
    vec3 c=mix(hor,zen,1.-exp(-y*3.2));
    float west=kind==1.?smoothstep(-.9,.7,dot(normalize(r.xz+1e-4),normalize(sun.xz))):1.;
    if(kind==1.)c=mix(mix(vec3(.50,.58,.72),zen,1.-exp(-y*3.)),c,west);
    c+=glow*glowI*(pow(sd,6.)*.35+pow(sd,60.)*.8+pow(sd,900.)*3.);
    vec2 p=r.xz/(y+.13);
    float big=fb(p*.55+7.),m;
    if(kind==1.){float small=fb(p*4.6+big*2.);m=smoothstep(.40,.72,big*.45+small*.62)*smoothstep(.30,.55,fb(p*.4+2.)*.6+west*.32);}
    else{float w=fb(vec2(p.x*.9+p.y*.35,p.y*1.9)+fb(p*1.3)*1.1);m=smoothstep(.50,.86,w*.75+big*.38);}
    m*=cloud*1.5*smoothstep(.0,.14,r.y);m=min(m,.95);
    float lit=smoothstep(.2,.9,fb(p*2.2+sun.xz*.35+1.));
    c=mix(c,mix(cs,cc,lit)+glow*glowI*pow(sd,5.)*.5,m);
    if(kind==2.){vec2 g=floor(r.xz/(r.y+.4)*230.);float s=h(g);c+=step(.9985,s)*h(g+3.)*vec3(.55,.62,.8)*smoothstep(.1,.5,r.y)*(1.-m);}
    if(r.y<0.)c=mix(hor,hor*(kind==0.?vec3(.42,.56,.72):vec3(.7)),smoothstep(0.,-.45,r.y));
    gl_FragColor=vec4(c,1.);}`});
const skyScene=new THREE.Scene();skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(10,48,24),skyMat));
function makeSky(t,size){
  const u=skyMat.uniforms;u.zen.value.set(t.zen);u.hor.value.set(t.hor);u.glow.value.set(t.glow);u.cc.value.set(t.cloudCol);u.cs.value.set(t.shade);u.sun.value.copy(t.sun).normalize();u.glowI.value=t.glowI;u.cloud.value=t.cloud;u.kind.value=t.kind;
  const rt=new THREE.WebGLCubeRenderTarget(size,{type:THREE.HalfFloatType,generateMipmaps:false});
  const cc=new THREE.CubeCamera(.1,50,rt);cc.update(renderer,skyScene);return rt.texture;
}
// soft boxes overhead: what metal, nets and benches see under the floodlights
function floodEnv(){
  const s=new THREE.Scene();s.background=new THREE.Color('#5b6472');
  const add=(x,z,y,w,I)=>{const m=new THREE.Mesh(new THREE.SphereGeometry(w,12,8),new THREE.MeshBasicMaterial({color:new THREE.Color(I,I*.95,I*.86)}));m.position.set(x,y,z);s.add(m)};
  for(const a of[.5,1.9,3.4,4.9])add(Math.cos(a)*9,Math.sin(a)*9,8,1.5,16);
  const g=new THREE.Mesh(new THREE.CircleGeometry(30,24),new THREE.MeshBasicMaterial({color:'#23384f'}));g.rotation.x=-Math.PI/2;g.position.y=-2;s.add(g);
  return pmrem.fromScene(s,.03).texture;
}

// ---- sun
const sun=new THREE.DirectionalLight('#fff',3);scene.add(sun,sun.target);
sun.castShadow=true;sun.shadow.mapSize.setScalar(touch?3072:4096);sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;sun.shadow.radius=1.6;
{const c=sun.shadow.camera;c.left=-54;c.right=54;c.top=44;c.bottom=-44;c.near=1;c.far=260}
sun.target.position.copy(V(4,0,0));

// ---- load
const SETS={"now":{"name":"Today","bytes":7971857,"parts":["court","solid","terrain"],"night":4,"bounce":{"solid":{"day":0.3282,"sunrise":0.2231}},"lamps":[[-18.17,8.27,11.35,3.2],[-18.17,9.4,11.35,3.2],[-18.17,10.53,11.35,3.2],[-36.48,8.27,11.35,3.2],[-36.48,9.4,11.35,3.2],[-36.48,10.53,11.35,3.2],[-9.13,8.27,11.35,3.2],[-9.13,9.4,11.35,3.2],[-9.13,10.53,11.35,3.2],[8.53,8.27,11.35,3.2],[8.53,9.02,11.35,3.2],[8.53,9.78,11.35,3.2],[8.53,10.53,11.35,3.2],[-18.17,-8.93,11.35,3.2],[-18.17,-7.8,11.35,3.2],[-18.17,-6.67,11.35,3.2],[-36.48,-8.93,11.35,3.2],[-36.48,-7.8,11.35,3.2],[-36.48,-6.67,11.35,3.2],[-9.13,-8.93,11.35,3.2],[-9.13,-7.8,11.35,3.2],[-9.13,-6.67,11.35,3.2],[8.53,-8.93,11.35,3.2],[8.53,-8.18,11.35,3.2],[8.53,-7.42,11.35,3.2],[8.53,-6.67,11.35,3.2],[23.7,-14,4.7,1.8],[23.7,-3,4.7,1.8],[23.7,8,4.7,1.8]]}};
const OFFER=(document.documentElement.dataset.versions||'now').split(' ');let got={},want=1;
const showLoad=()=>{const t=want,g=Object.values(got).reduce((a,b)=>a+b,0),p=Math.min(99,Math.round(g/t*100));if($('fill')){$('fill').style.width=p+'%';$('pct').textContent=p+'%'}$('waitpct').textContent=p+'%'};
async function bytes(url){
  const r=await fetch(url);if(!r.ok)throw new Error(url+' '+r.status);
  if(!r.body)return r.arrayBuffer();
  const rd=r.body.getReader(),parts=[];let n=0;
  for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);n+=value.length;got[url]=n;showLoad()}
  const o=new Uint8Array(n);let i=0;for(const p of parts){o.set(p,i);i+=p.length}return o.buffer;
}
async function lightTex(url){
  const b=new Blob([await bytes(url)],{type:'image/jpeg'}),im=await createImageBitmap(b,{imageOrientation:'none',colorSpaceConversion:'none'}).catch(()=>null);
  const t=new THREE.Texture(im);t.flipY=false;t.channel=1;t.anisotropy=aniso;t.needsUpdate=true;return t;
}
let mats,baked,trees,lampPts,bounce,cur,now='',views,mode='orbit';const built={};
const noFlip=THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0','1.0');

async function build(ver){
  const S=SETS[ver],mats={},baked={},trees=[],lampPts=[],group=new THREE.Group;got={};want=S.bytes;
  const L=new GLTFLoader().register(p=>{p.textureLoader=new THREE.TextureLoader;return{name:'plain-images'}}),names=S.parts;
  const bn=names.filter(n=>S.bounce[n]);
  const [glb,bx,tx]=await Promise.all([bytes(ver+'/arena.glb').then(b=>L.parseAsync(b,'')),
    Promise.all(bn.flatMap(n=>['day','sunrise'].map(k=>lightTex(`${ver}/${n}-${k}.jpg`)))),
    Promise.all(names.flatMap(n=>['sky','night'].map(k=>lightTex(`${ver}/${n}-${k}.jpg`))))]);
  names.forEach((n,i)=>{baked[n]={ao:tx[i*2],lm:tx[i*2+1]};tx[i*2+1].colorSpace=THREE.SRGBColorSpace});
  const bounce={};bx.forEach(t=>t.colorSpace=THREE.SRGBColorSpace);bn.forEach((n,i)=>bounce[n]={day:bx[i*2],sunrise:bx[i*2+1]});const root=glb.scene;root.updateMatrixWorld(true);
  const inst=new Map();
  root.traverse(o=>{
    if(!o.isMesh)return;const m=o.material,nm=m.name;m.userData.nm=nm;
    for(const k of['map','normalMap'])if(m[k])m[k].anisotropy=aniso;
    let p=o;while(p&&!/^(court|solid|terrain|detail|alpha|tree_)/.test(p.name))p=p.parent;const g=(p?.name.match(/^(court|solid|terrain|detail|alpha|tree_)/)||[])[0];
    if(g==='tree_'){const k=o.geometry.uuid;(inst.get(k)||inst.set(k,{geo:o.geometry,mat:m,at:[]}).get(k)).at.push(o.matrixWorld.clone());return}
    if(g==='court'&&m.normalScale)m.normalScale.multiplyScalar(.5);
    if(baked[g]&&!mats[nm]){m.aoMap=baked[g].ao;m.aoMapIntensity=1;m.lightMap=baked[g].lm;m.userData.baked=g}
    mats[nm]=m;o.receiveShadow=true;o.castShadow=!['chain','net','crest','skylight'].includes(nm)&&g!=='court'&&g!=='terrain';
    if(['chain','net'].includes(nm)){m.depthWrite=false;m.alphaTest=0;o.renderOrder=2}
    if(nm==='poly'||nm==='skylight'){m.depthWrite=false;o.renderOrder=3}
    if(nm==='lace'){m.alphaToCoverage=true}
    if(g==='terrain'){m.polygonOffset=true;m.polygonOffsetFactor=nm==='grass'?2:1;m.polygonOffsetUnits=2}
    if(nm==='white'){m.polygonOffset=false}
  });
  [...root.children].filter(c=>c.name.startsWith('tree_')).forEach(c=>root.remove(c));
  group.add(root);
  for(const{geo,mat,at}of inst.values()){
    const leaf=mat.name!=='bark',m=leaf?(mats[mat.name]||=mat):(mats.bark||=mat);
    if(leaf&&!m.userData.done){m.userData.done=1;m.vertexColors=true;m.alphaTest=.42;m.alphaToCoverage=true;m.roughness=.8;m.side=THREE.DoubleSide;m.shadowSide=THREE.DoubleSide;
      m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',noFlip)}}
    if(leaf){ // deeper and lower leaves get less light
      geo.computeBoundingBox();const b=geo.boundingBox,c=b.getCenter(new THREE.Vector3),h=b.getSize(new THREE.Vector3).multiplyScalar(.5),p=geo.attributes.position,a=new Float32Array(p.count*3);
      for(let i=0;i<p.count;i++){const x=(p.getX(i)-c.x)/h.x,y=(p.getY(i)-c.y)/h.y,z=(p.getZ(i)-c.z)/h.z,r=Math.min(1,Math.sqrt(x*x+y*y+z*z)),v=(.34+.66*r**1.6)*(.78+.22*(y*.5+.5));a[i*3]=v*1.02;a[i*3+1]=v;a[i*3+2]=v*.96}
      geo.setAttribute('color',new THREE.BufferAttribute(a,3));
    }
    const I=new THREE.InstancedMesh(geo,m,at.length);at.forEach((M,i)=>{I.setMatrixAt(i,M);I.setColorAt(i,new THREE.Color(1,1,1))});
    I.castShadow=true;I.receiveShadow=true;I.frustumCulled=false;I.userData.at=at;trees.push(I);group.add(I);
  }
  // lamp glows for the night
  const cv=document.createElement('canvas');cv.width=cv.height=128;const x=cv.getContext('2d'),gr=x.createRadialGradient(64,64,0,64,64,64);
  gr.addColorStop(0,'rgba(255,250,235,1)');gr.addColorStop(.08,'rgba(255,246,224,.75)');gr.addColorStop(.25,'rgba(255,236,200,.18)');gr.addColorStop(1,'rgba(255,230,190,0)');x.fillStyle=gr;x.fillRect(0,0,128,128);
  const gt=new THREE.CanvasTexture(cv);gt.colorSpace=THREE.SRGBColorSpace;
  for(const[e,n,u,s]of S.lamps){const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:gt,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,fog:false}));sp.position.copy(V(e,n,u));sp.scale.setScalar(s);sp.visible=false;group.add(sp);lampPts.push(sp)}
  group.visible=false;scene.add(group);return{group,mats,baked,trees,lampPts,bounce,S};
}
async function use(ver){
  if(cur===ver)return;const first=!cur;cur=ver;if($('kinds'))press('kinds',ver);
  if(!built[ver]&&!first){$('wait').hidden=false}
  let b;try{b=built[ver]||=await build(ver)}finally{$('wait').hidden=true}
  if(cur!==ver)return;
  for(const o of Object.values(built))o.group.visible=o===b;
  ({mats,baked,trees,lampPts,bounce}=b);
  if(!first){setTime(now);if(at==='all')go('all')}
}
async function start(){
  const v=Q.get('m')||OFFER[0];await use(OFFER.includes(v)?v:OFFER[0]);
  now=Q.get('t')||'day';buildUI();setTime(now);go(Q.get('v')||'all',true);resize();renderer.shadowMap.needsUpdate=true;
  $('ui').hidden=false;draw();
  requestAnimationFrame(()=>{$('load').classList.add('done');document.documentElement.dataset.ready='1';setTimeout(()=>$('load').remove(),700)});
}
const skyCache={};let flood;
function setTime(k){
  const t=TIMES[k]||TIMES.day;now=k;
  const s=skyCache[k]||=(()=>{const bg=makeSky(t,touch?768:1024);return{bg,env:pmrem.fromCubemap(bg).texture}})();
  scene.background=s.bg;scene.environment=s.env;scene.environmentIntensity=t.env;
  scene.fog=new THREE.FogExp2(t.fog,t.fogD);renderer.toneMappingExposure=t.exp;
  sun.color.set(t.sunCol);sun.intensity=t.sunI;sun.position.copy(sun.target.position).addScaledVector(t.sun.clone().normalize(),120);sun.castShadow=k!=='night';
  const night=k==='night';if(night)flood||=floodEnv();
  for(const[n,m]of Object.entries(mats)){
    if(m.userData.baked){const g=m.userData.baked;const S=SETS[cur];m.lightMap=night||!bounce[g]?baked[g].lm:bounce[g][k];m.lightMapIntensity=night?Math.PI*S.night:bounce[g]?Math.PI*S.bounce[g][k]:0;if(g==='court')m.roughness=.86}
    else{m.envMap=night?flood:null;m.envMapIntensity=night?(m.userData.done||n==='bark'?.62:n==='navy'?3:n==='lace'?.8:2.4):1}
    if(n==='lampface'){m.emissive.set('#fff4e0');m.emissiveIntensity=night?4:.75}
    if(n==='glow'){m.emissive.set('#ffab52');m.emissiveIntensity=night?2.6:.7}
    if(n==='glass'){m.emissive.set('#ffcf94');m.emissiveIntensity=night?.05:0;m.roughness=.05}
    m.needsUpdate=true;
  }
  const c=new THREE.Color,p=new THREE.Vector3;
  for(const I of trees){I.userData.at.forEach((M,i)=>{let v=1;if(night){p.setFromMatrixPosition(M);const dx=Math.max(-37-p.x,0,p.x-24),dz=Math.max(Math.abs(p.z)-18,0);v=.85/(1+((dx*dx+dz*dz)/90));v=Math.max(v,.04)}I.setColorAt(i,c.setScalar(v))});I.instanceColor.needsUpdate=true}
  for(const l of lampPts)l.visible=night;
  renderer.shadowMap.needsUpdate=true;press('times',k);dirty=true;
}

// ---- moving around
const orbit=new OrbitControls(camera,canvas);
Object.assign(orbit,{enableDamping:!calm,dampingFactor:.07,minDistance:3,maxDistance:130,maxPolarAngle:1.53,rotateSpeed:.6,zoomSpeed:.8,autoRotateSpeed:.45,screenSpacePanning:false});
orbit.addEventListener('change',()=>{dirty=true});
views={ // from, looking at
  all:['Overview',V(9,57,36),V(3,1,-1),1],
  gate:['Entrance',V(-12.6,21.6,2.0),V(-13.6,10,2.5),0],
  trees:['Lapangan 1',V(-22.6,16.6,2.5),V(-27.6,-4,1.0),0],
  mid:['Lapangan 2',V(-8.3,15.6,2.0),V(1.6,2,.9),0],
  pink:['Lapangan 3',V(13.2,17,2.3),V(18.4,-4,1.2),0],
  walk:['Walk around'],
};
let fly=null,dirty=true,at='all';const walk={yaw:0,pitch:0,pos:V(0,0,0),to:null,keys:{}};
const portrait=()=>innerWidth/innerHeight<.9;
function go(k,cut){
  if(!views[k])k='all';at=k;press('places',k);
  if(k==='walk'){
    const d=camera.getWorldDirection(new THREE.Vector3);mode='walk';orbit.enabled=false;orbit.autoRotate=false;
    const far=camera.position.y>4;const p=far?V(-11.6,18,1.65):camera.position.clone();walk.yaw=far?Math.PI+.12:Math.atan2(-d.x,-d.z);walk.pitch=0;solve(p,p);p.y=floor(p)+1.65;
    walk.pos.copy(p);walk.to=null;place(p,look(p),cut);$('hint').textContent=touch?'Tap the ground to walk there, drag to look':'Click the ground or use the arrow keys to walk, drag to look';canvas.focus({preventScroll:true});return;
  }
  if(mode==='orbit'){orbit.autoRotate=false;orbit.enableDamping=false;orbit.update();orbit.enableDamping=!calm} // stop any leftover turning
  mode='orbit';const[,from,aim,big]=views[k];let f=from.clone();
  if(portrait())big?f=V(6,96,84):f.sub(aim).multiplyScalar(1.12).add(aim);if(/trees|mid|pink/.test(k))f.z=Math.max(f.z,-18.1);
  orbit.autoRotate=!!big&&!calm&&!Q.has('still');$('hint').textContent=touch?'Drag to turn, pinch to come closer':'Drag to turn, scroll to come closer';place(f,aim.clone(),cut);
}
const look=p=>new THREE.Vector3(-Math.sin(walk.yaw)*Math.cos(walk.pitch),Math.sin(walk.pitch),-Math.cos(walk.yaw)*Math.cos(walk.pitch)).add(p);
function place(p,t,cut){
  orbit.enabled=false;const p0=camera.position.clone(),t0=mode==='walk'?camera.getWorldDirection(new THREE.Vector3).multiplyScalar(6).add(p0):orbit.target.clone();
  if(cut||calm){camera.position.copy(p);orbit.target.copy(t);camera.lookAt(t);orbit.enabled=mode==='orbit';dirty=true;return}
  const lift=Math.min(9,p0.distanceTo(p)*.22);fly={p0,t0,p,t,lift,s:performance.now(),d:1500};
}
// solid things you cannot walk through: west, south, east, north
const WALLS=[[-16.4,-16.3,-10.6,9.2],[10.8,-18.5,20.5,-17.9],[-14.3,9.8,-12.7,12.5],[-15.9,12.4,-15.2,13.1],[-11.8,12.4,-11.1,13.1],[-33.3,-.12,-20.3,.12],[-6.5,-.12,6.5,.12],[10.7,-.12,23.7,.12],[8.1,2,9.6,5.3],[8.1,-4.7,9.6,-1.4],[-8,-.5,-6.9,.5],[-9.7,3,-8.9,4.8],[-9.7,-4.8,-8.9,-3],[-34.1,20.1,-24.2,23.4],[-5.8,20.1,4.1,23.4]];
function solve(p,from){
  let x=p.x,n=-p.z;const r=.35,x0=from.x,n0=-from.z;
  if(n>18.3&&(x<-16.6||x>-10.4)){if(n0<=18.7)n=18.3;else n=Math.max(n,19.4)}
  if(n>18.3&&n<19.4)x=Math.min(-10.4,Math.max(-16.6,x));
  x=Math.min(23.2,Math.max(-36.8,x));n=Math.min(36,Math.max(-18.1,n));
  for(const[a,b,c,d]of WALLS)if(x>a-r&&x<c+r&&n>b-r&&n<d+r){const o=[x-a+r,c+r-x,n-b+r,d+r-n],i=o.indexOf(Math.min(...o));if(i===0)x=a-r;else if(i===1)x=c+r;else if(i===2)n=b-r;else n=d+r}
  p.x=x;p.z=-n;return p;
}
const floor=p=>{const n=-p.z;return p.x>-17.1&&p.x<-9.9&&n>-16.4&&n<14.1?.3:0};
let down=null;
canvas.addEventListener('pointerdown',e=>{orbit.autoRotate=false;fly=mode==='walk'?null:fly;down={x:e.clientX,y:e.clientY,lx:e.clientX,ly:e.clientY,id:e.pointerId,moved:0};if(mode==='walk')canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(mode!=='walk'||!down||down.id!==e.pointerId)return;const dx=e.clientX-down.lx,dy=e.clientY-down.ly;down.lx=e.clientX;down.ly=e.clientY;down.moved+=Math.abs(dx)+Math.abs(dy);if(down.moved>8){const k=camera.fov/innerHeight*Math.PI/180*1.15;walk.yaw+=dx*k;walk.pitch=Math.max(-1.1,Math.min(1.1,walk.pitch+dy*k));dirty=true}});
canvas.addEventListener('pointerup',e=>{if(mode==='walk'&&down&&down.moved<=8){const r=new THREE.Raycaster;r.setFromCamera(new THREE.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),camera);const d=r.ray.direction;if(d.y<-.02){const t=-camera.position.y/d.y;walk.to=r.ray.at(Math.min(t,30),new THREE.Vector3)}}down=null});
canvas.addEventListener('pointercancel',()=>down=null);
canvas.addEventListener('wheel',e=>{orbit.autoRotate=false;if(mode==='walk'){e.preventDefault();const s=look(new THREE.Vector3).setY(0).normalize().multiplyScalar(-e.deltaY*.006);const o=walk.pos.clone();walk.pos.add(s);solve(walk.pos,o);dirty=true}},{passive:false});
const KEY={ArrowUp:'f',w:'f',W:'f',ArrowDown:'b',s:'b',S:'b',ArrowLeft:'l',a:'l',A:'l',ArrowRight:'r',d:'r',D:'r'};
canvas.addEventListener('keydown',e=>{const k=KEY[e.key];if(!k)return;e.preventDefault();if(mode==='walk'){walk.keys[k]=e.key.length>1?1:2;walk.to=null}else{const o=camera.position.clone().sub(orbit.target);o.applyAxisAngle(new THREE.Vector3(0,1,0),k==='l'?.09:k==='r'?-.09:0);if(k==='f'||k==='b')o.multiplyScalar(k==='f'?.94:1.06);orbit.autoRotate=false;camera.position.copy(orbit.target).add(o)}});
addEventListener('keyup',e=>{delete walk.keys[KEY[e.key]]});addEventListener('blur',()=>{walk.keys={}});
function step(dt){
  const K=walk.keys,o=walk.pos.clone(),v=new THREE.Vector3,f=look(new THREE.Vector3).setY(0).normalize(),r=new THREE.Vector3(-f.z,0,f.x);
  if(K.f)v.add(f);if(K.b)v.sub(f);if(K.l===1)walk.yaw+=dt*1.5;if(K.r===1)walk.yaw-=dt*1.5;if(K.l===2)v.sub(r);if(K.r===2)v.add(r);
  if(walk.to){const d=walk.to.clone().sub(walk.pos).setY(0),l=d.length();if(l<.15)walk.to=null;else v.copy(d).multiplyScalar(Math.min(1,l)/l*1.5)}
  if(v.lengthSq()){walk.pos.addScaledVector(v,dt*3);solve(walk.pos,o);if(walk.to&&walk.pos.distanceTo(o)<dt*.4)walk.to=null}
  const y=floor(walk.pos)+1.65;walk.pos.y+=(y-walk.pos.y)*Math.min(1,dt*9);
  if(v.lengthSq()||K.l||K.r||Math.abs(y-walk.pos.y)>.002)dirty=true;
  if(dirty){camera.position.copy(walk.pos);camera.lookAt(look(walk.pos))}
}

// ---- buttons
function buildUI(){
  const mk=(box,k,n,f)=>{const b=document.createElement('button');b.type='button';b.id=box+'-'+k;b.dataset.k=k;b.textContent=n;b.onclick=()=>{f(k);b.scrollIntoView({block:'nearest',inline:'nearest'})};$(box).append(b)};
  for(const k in views)mk('places',k,views[k][0],k=>go(k));for(const k in TIMES)mk('times',k,TIMES[k].name,setTime);press('times',now);
  if(OFFER.length>1){for(const k of OFFER)mk('kinds',k,SETS[k].name,use);press('kinds',cur)}
}
function press(box,k){for(const b of $(box).children)b.setAttribute('aria-pressed',b.dataset.k===k)}

// ---- drawing, only when something changed
function resize(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=w/h<.9?66:w/h<1.4?58:50;camera.updateProjectionMatrix();dirty=true}
addEventListener('resize',resize);
let last=0;
function draw(t=performance.now()){
  requestAnimationFrame(draw);const dt=Math.min(.05,(t-last)/1000);last=t;
  if(fly){const k=Math.min(1,(t-fly.s)/fly.d),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;camera.position.lerpVectors(fly.p0,fly.p,e);camera.position.y+=Math.sin(e*Math.PI)*fly.lift;const at=new THREE.Vector3().lerpVectors(fly.t0,fly.t,e);camera.lookAt(at);dirty=true;if(k>=1){orbit.target.copy(fly.t);fly=null;orbit.enabled=mode==='orbit'}}
  else if(mode==='walk')step(dt);
  else{orbit.update(dt);const g=orbit.target;const x=THREE.MathUtils.clamp(g.x,-36,44),z=THREE.MathUtils.clamp(g.z,-24,24);if(x!==g.x||z!==g.z||g.y<0||g.y>5)g.set(x,THREE.MathUtils.clamp(g.y,0,5),z);if(camera.position.y<.5)camera.position.y=.5}
  if(dirty){dirty=false;renderer.render(scene,camera)}
}
canvas.addEventListener('webglcontextlost',e=>e.preventDefault());canvas.addEventListener('webglcontextrestored',()=>{renderer.shadowMap.needsUpdate=true;dirty=true});
start().catch(e=>{console.error(e);$('load').innerHTML='<p>The model did not load. Check your connection and open the page again.</p>'});
