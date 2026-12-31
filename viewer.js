import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const state={version:'proposed',tab:'views',view:'overall',projection:'perspective',dims:false,walls:false,quality:!matchMedia('(max-width: 800px)').matches,selected:null,isolate:false,filter:'all',priority:'all',onlyOpen:false,completed:new Set(JSON.parse(localStorage.getItem('brioso-completed')||'[]'))};
const views=[
 {id:'overall',name:'Overall clinic',icon:'◈',target:[2.05,.6,0],radius:6.4,dir:[-1.0,1.8,-1.25]},
 {id:'plan',name:'Floor plan',icon:'▦',target:[2.05,.5,0],radius:6.2,dir:[0,1,.001],ortho:true},
 {id:'front',name:'Front elevation',icon:'▤',target:[2.05,1.1,-.5],radius:6.3,dir:[0,0,-1],ortho:true},
 {id:'side',name:'Side elevation',icon:'▥',target:[2.05,1.1,0],radius:6.4,dir:[1,0,0],ortho:true},
 {id:'entrance',name:'Entrance & signage',icon:'⌂',target:[2.5,1,-2.5],radius:2.7,dir:[.7,.8,-1]},
 {id:'lounge',name:'Semi-outdoor lounge',icon:'♧',target:[1.95,.8,-3.7],radius:2.7,dir:[1,1.1,-.9]},
 {id:'reception',name:'Reception & mirror',icon:'▣',target:[3.25,1.05,-1.78],radius:2.25,dir:[-.8,1.2,1]},
 {id:'clinic',name:'Dental clinic / 3-in-1',icon:'✚',target:[3.0,1.02,1.1],radius:2.65,dir:[-1,1.3,-.8]},
 {id:'lab',name:'Sink & laboratory',icon:'▥',target:[2.75,1.05,3.0],radius:2.4,dir:[-.8,1.25,-1]},
 {id:'storage',name:'Supply storage',icon:'▥',target:[1.3,1.0,-.45],radius:1.3,dir:[1,1.2,-1]},
 {id:'pantry',name:'Pantry & cleaning',icon:'▧',target:[.65,1.0,3],radius:1.55,dir:[1,1.2,-1]},
 {id:'toilet',name:'Toilet & shower',icon:'▤',target:[1.35,.8,4.55],radius:1.8,dir:[1,1.4,-1]},
 {id:'bedroom',name:'Family rest room',icon:'▰',target:[1.05,.85,1.13],radius:1.8,dir:[1,1.3,-1]}
];
const V=a=>new THREE.Vector3(...a);
const scenes=new Map(), loaded=new Map(); let manifest,tasks, sync=false, pointerDown=null;
const status=t=>$('#status').textContent=t;
const loadText=t=>$('#loading-detail').textContent=t;
function visibleVersions(){return state.version==='compare'?['existing','proposed']:[state.version]}
function createScene(version){
 const wrap=document.createElement('div');wrap.className='canvas-wrap';wrap.dataset.version=version;$('#scene').prepend(wrap);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,state.quality?1.6:1.0));renderer.setClearColor(0xffffff);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;renderer.toneMappingExposure=1.0;renderer.shadowMap.enabled=state.quality;renderer.shadowMap.type=THREE.VSMShadowMap;wrap.append(renderer.domElement);
 const scene=new THREE.Scene(), group=new THREE.Group(), measures=new THREE.Group();scene.add(group,measures);
 const pmrem=new THREE.PMREMGenerator(renderer), room=new RoomEnvironment();scene.environment=pmrem.fromScene(room,.025).texture;room.dispose();pmrem.dispose();scene.environmentIntensity=.45;
 scene.add(new THREE.HemisphereLight(0xffffff,0xababae,.76));
 // Diffuse lateral daylight: distinct light and shade planes, with a soft penumbra.
 const sun=new THREE.DirectionalLight(0xffffff,1.05);
 sun.position.set(-6.5,7.5,-1.8);sun.target.position.set(2.05,.85,0);scene.add(sun.target);
 sun.castShadow=state.quality;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-7.8,right:7.8,top:7.8,bottom:-7.8,near:0.5,far:28});
 sun.shadow.bias=-.0002;sun.shadow.normalBias=.006;sun.shadow.radius=6;sun.shadow.blurSamples=8;sun.shadow.intensity=.88;scene.add(sun);
 const fill=new THREE.DirectionalLight(0xffffff,.13);fill.position.set(5,5,7);scene.add(fill);
 const persp=new THREE.PerspectiveCamera(42,1,.02,120), ortho=new THREE.OrthographicCamera(-6,6,6,-6,.01,100);let camera=persp;
 const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=false;controls.minDistance=.18;controls.maxDistance=60;controls.screenSpacePanning=true;controls.minZoom=.08;controls.maxZoom=30;controls.zoomSpeed=.9;controls.rotateSpeed=.75;
 const composer=new EffectComposer(renderer);const renderPass=new RenderPass(scene,persp);composer.addPass(renderPass);
 const aoPass=new GTAOPass(scene,persp,1,1);aoPass.updateGtaoMaterial({radius:.68,thickness:.65,distanceExponent:1.65,scale:1.15,samples:32});aoPass.blendIntensity=1.0;aoPass.updatePdMaterial?.({radius:6,rings:3,samples:16,depthPhi:3,normalPhi:8,lumaPhi:5});const aoRender=aoPass.render.bind(aoPass);aoPass.render=(...args)=>{const hidden=[];group.traverse(x=>{if(x.isMesh&&x.visible&&(x.material.transparent||/curtain.*mesh|mesh.*curtain/i.test(x.material.name))){hidden.push(x);x.visible=false;}});try{aoRender(...args);}finally{for(const x of hidden)x.visible=true;}};composer.addPass(aoPass);composer.addPass(new OutputPass());
 const obj={composer,renderPass,aoPass,version,wrap,renderer,scene,group,measures,persp,ortho,camera,controls,sun,span:6.0,labels:[],assets:[],ready:false};
 const rs=new ResizeObserver(()=>resize(obj));rs.observe(wrap);obj.resizeObserver=rs;
 controls.addEventListener('change',()=>{if(!sync){sync=true;for(const s of scenes.values()){if(s!==obj&&s.ready&&s.wrap.style.display!=='none'){s.camera.position.copy(obj.camera.position);s.camera.quaternion.copy(obj.camera.quaternion);s.controls.target.copy(obj.controls.target);s.camera.zoom=obj.camera.zoom;s.camera.updateProjectionMatrix();s.controls.update();render(s);}}sync=false;}render(obj);});
 renderer.domElement.addEventListener('pointerdown',e=>pointerDown=[e.clientX,e.clientY]);
 renderer.domElement.addEventListener('pointerup',e=>{if(!pointerDown||Math.hypot(e.clientX-pointerDown[0],e.clientY-pointerDown[1])>5)return;let r=renderer.domElement.getBoundingClientRect(),mouse=new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),ray=new THREE.Raycaster();ray.setFromCamera(mouse,obj.camera);let hit=ray.intersectObjects(obj.group.children,true).find(x=>x.object.visible&&x.object.parent.visible&&manifest[version].cabinetry[x.object.userData.category]);if(hit){state.selected=hit.object.userData.category;state.tab='inspect';state.dims=true;state.isolate=false;updateControls();renderPanel();updateVisibility();}});
 scenes.set(version,obj);return obj;
}
function render(o){if(!o||!o.ready||o.wrap.style.display==='none')return;if(state.quality){o.renderPass.camera=o.camera;o.aoPass.camera=o.camera;o.composer.render();}else{o.renderer.render(o.scene,o.camera);}updateLabels(o);}
function resize(o){const w=o.wrap.clientWidth,h=o.wrap.clientHeight;if(!w||!h)return;o.renderer.setSize(w,h,false);o.composer.setPixelRatio(Math.min(devicePixelRatio,state.quality?1.3:1));o.composer.setSize(w,h);o.persp.aspect=w/h;o.persp.updateProjectionMatrix();const a=w/h;o.ortho.left=-o.span*a;o.ortho.right=o.span*a;o.ortho.top=o.span;o.ortho.bottom=-o.span;o.ortho.updateProjectionMatrix();render(o);}
async function fetchModel(key){
 if(loaded.has(key))return loaded.get(key);
 const promise=(async()=>{const files=manifest[key].files;const data=await Promise.all(files.map(async file=>{let r=await fetch('./'+file);if(!r.ok)throw new Error('Model asset not found: '+file);return r.arrayBuffer();}));const stream=new Blob(data).stream().pipeThrough(new DecompressionStream('gzip'));const glb=await new Response(stream).arrayBuffer();return await new Promise((resolve,reject)=>new GLTFLoader().parse(glb,new URL('./',location.href).href,resolve,reject));})();loaded.set(key,promise);try{return await promise;}catch(e){loaded.delete(key);throw e;}
}
const finishCache=new Map();
function finishTexture(kind){
 if(finishCache.has(kind))return finishCache.get(kind);
 const n=256, h=new Float32Array(n*n), tone=new Uint8Array(n*n*4), normals=new Uint8Array(n*n*4), roughness=new Uint8Array(n*n*4);
 let seed=12421;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 const grids=new Map();
 function noise(x,y,nx,ny){const key=nx+':'+ny;let a=grids.get(key);if(!a){a=Float32Array.from({length:nx*ny},()=>rand()-.5);grids.set(key,a);}x=((x%1+1)%1)*nx;y=((y%1+1)%1)*ny;const ix=Math.floor(x),iy=Math.floor(y);let u=x-ix,v=y-iy;u=u*u*(3-2*u);v=v*v*(3-2*v);const g=(i,j)=>a[(j%ny)*nx+(i%nx)];return (1-v)*((1-u)*g(ix,iy)+u*g(ix+1,iy))+v*((1-u)*g(ix,iy+1)+u*g(ix+1,iy+1));}
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=y*n+x,u=x/n*Math.PI*2,v=y/n*Math.PI*2,r=rand()-.5;
  let q=r*.18;
  if(kind==='wood'){const xx=x/n+.013*noise(x/n,y/n,5,3)+.008*noise(x/n,y/n,9,4);q=.6*noise(xx,y/n,18,2)+.32*noise(xx,y/n,70,4)+.16*noise(xx,y/n,128,10)+r*.075;}
  else if(kind==='fabric')q=.34*Math.sin(u*48)*Math.sin(v*48)+r*.12;
  else if(kind==='metal')q=.28*Math.sin(u*58)+r*.1;
  else if(kind==='plaster')q=.26*r+.12*Math.sin(u*27)*Math.sin(v*23);
  else if(kind==='stone')q=.2*Math.sin(u*5+Math.sin(v*3))+.12*Math.sin(v*17+Math.sin(u*6))+r*.22;
  h[i]=q;
  let b=kind==='wood'?Math.round(244+q*26):kind==='fabric'?Math.round(239+q*12):Math.round(249+q*9);
  tone.set([b,b,b,255],i*4);
  let rr=Math.round(220+q*25);roughness.set([rr,rr,rr,255],i*4);
 }
 const amp=kind==='fabric'? .15:kind==='wood'?.10:kind==='plaster'?.18:kind==='metal'?.12:.1;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=y*n+x,dx=(h[y*n+(x+1)%n]-h[y*n+(x+n-1)%n])*amp,dy=(h[((y+1)%n)*n+x]-h[((y+n-1)%n)*n+x])*amp;const len=Math.hypot(dx,dy,1);normals.set([Math.round(127.5-127.5*dx/len),Math.round(127.5-127.5*dy/len),Math.round(127.5+127.5/len),255],i*4);}
 function tex(data,color){const t=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.needsUpdate=true;return t;}
 const result={map:tex(tone,true),normal:tex(normals,false),rough:tex(roughness,false)};finishCache.set(kind,result);return result;
}
function projectUV(g,scale){
 const p=g.attributes.position,n=g.attributes.normal;if(!p||!n)return;const uv=new Float32Array(p.count*2);
 for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.abs(n.getX(i)),b=Math.abs(n.getY(i)),c=Math.abs(n.getZ(i));let u,v;
 if(b>=a&&b>=c){u=x;v=z;}else if(a>=c){u=z;v=y;}else{u=x;v=y;}uv[i*2]=u/scale;uv[i*2+1]=v/scale;
 }g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}
function enhanceMaterial(mesh,m){
 const name=m.name.toLowerCase();m.envMapIntensity=.65;let type='',scale=.35,rough=m.roughness;
 if(m.map){m.map.anisotropy=12;rough=name.includes('wood')?.46:.36;type='stone';}
 else if(/honey brown|wood|laminate/.test(name)){type='wood';scale=.8;rough=.48;}
 else if(/fabric|curtain|bedding|mattress|upholster|cushion|linen/.test(name)&&!(/track|metal|glider|nylon/.test(name))){type='fabric';scale=.10;rough=.91;}
 else if(/paint|masonry|wall|sealed board/.test(name)){type='plaster';scale=.28;rough=name==='paint (1)'?.36:.72;}
 else if(/ceramic|porcelain|tile|stone|solid surface|pot/.test(name)){type='stone';scale=.55;rough=.40;}
 else if(/stainless|steel|alumini|chrome/.test(name)){type='metal';scale=.2;rough=name.includes('polished')?.14:.28;}
 if(type){const t=finishTexture(type);if(!m.map){projectUV(mesh.geometry,scale);if(type==='wood'||type==='fabric')m.map=t.map;}if(!m.transparent){m.normalMap=t.normal;m.normalScale.set(type==='stone'?.2:.24,type==='stone'?.2:.24);}m.roughnessMap=t.rough;m.roughness=rough;}
 if(name==='paint (1)'){
  // Rhino diffuse is #331b35; no procedural color tint. Suppress white room-environment glare.
  m.color.setRGB(51/255,27/255,53/255,THREE.SRGBColorSpace);m.map=null;m.normalMap=null;m.roughnessMap=null;m.roughness=.70;m.metalness=0;m.envMapIntensity=.10;
  // Physical dielectric with subdued specular lobe, retaining directional shading.
  const p=new THREE.MeshPhysicalMaterial({name:m.name,color:m.color.clone(),side:m.side,metalness:0,roughness:.46,envMapIntensity:.30,specularIntensity:.28});
  // Rendered Rhino reference is a muted neutral-purple, due to neutral reflected light.
  // Use a small neutral ambient contribution, instead of a saturated paint override.
  p.emissive.setRGB(.031,.031,.031,THREE.LinearSRGBColorSpace);p.emissiveIntensity=1;
  mesh.material=p;m=p;
 }
 if(name==='entrance reception muted pink'){m.color.setRGB(189/255,163/255,191/255,THREE.SRGBColorSpace);m.map=null;m.roughness=.85;m.envMapIntensity=.10;}
 if(name==='leaves'){m.roughness=.37;m.envMapIntensity=.7;m.side=THREE.DoubleSide;}
 if(name.includes('mirror')){m.roughness=.035;m.metalness=1;m.envMapIntensity=1.3;}
 m.needsUpdate=true;
}
function addAsset(o,gltf){
 const model=gltf.scene;model.traverse(x=>{if(x.isMesh){x.castShadow=true;x.receiveShadow=true;const m=x.material;if(m){enhanceMaterial(x,m);if(x.material.transparent){x.material.depthWrite=false;x.castShadow=false;}}}});o.group.add(model);o.assets.push(model);
}
async function ensure(v){
 if(scenes.has(v))return scenes.get(v);const o=createScene(v);
 try{const model=await fetchModel(v);addAsset(o,model);o.ready=true;applyView(o);updateVisibility();if(v==='proposed'){loadText('Loading detailed plant assets…');fetchModel('proposed-plants').then(p=>{addAsset(o,p);updateVisibility();$('#detail-status').textContent='Plant detail loaded';render(o);}).catch(e=>{$('#detail-status').textContent='Plant detail unavailable';console.error(e);});}return o;}catch(e){scenes.delete(v);o.wrap.remove();o.renderer.dispose();o.resizeObserver.disconnect();throw e;}
}
async function switchVersion(v){
 state.version=v;state.isolate=false;state.selected=null;document.body.classList.toggle('compare',v==='compare');$('#compare-labels').hidden=v!=='compare';$('#loading').hidden=false;$('#scene-error').hidden=true;loadText('Loading '+(v==='compare'?'both aligned models':v+' model')+'…');for(const o of scenes.values())o.wrap.style.display='none';updateControls();renderPanel();
 try{const wanted=visibleVersions();for(const version of wanted)await ensure(version);if(v!==state.version)return;for(const [k,o] of scenes){o.wrap.style.display=wanted.includes(k)?'block':'none';o.wrap.style.order=k==='existing'?0:1;}for(const version of wanted){const o=scenes.get(version);resize(o);applyView(o);}updateVisibility();$('#loading').hidden=true;status(v==='compare'?'Aligned comparison':v==='existing'?'Existing model ready':'Proposed model ready');}catch(e){console.error(e);$('#loading').hidden=true;$('#scene-error').hidden=false;$('#scene-error').textContent='Could not load the 3D model. '+e.message+' Refresh to retry.';status('Load failed');}
}
function applyView(o){
 const v=views.find(x=>x.id===state.view)||views[0], target=V(v.target);let dir=V(v.dir).normalize(), radius=v.radius;
 if(state.selected&&state.isolate){const m=manifest[o.version].cabinetry[state.selected];if(m){const lo=V(m.min),hi=V(m.max);target.copy(lo).add(hi).multiplyScalar(.5);radius=Math.max(.4,hi.distanceTo(lo)*.72);dir=V([1,.85,1.2]).normalize();}}
 const orth=state.projection==='orthographic'||v.ortho;o.camera=orth?o.ortho:o.persp;o.controls.object=o.camera;o.camera.zoom=1;o.span=radius;o.camera.position.copy(target).addScaledVector(dir,orth?radius*3:radius*2.45);o.camera.up.set(0,1,0);o.camera.lookAt(target);o.controls.target.copy(target);o.camera.updateProjectionMatrix();resize(o);sync=true;o.controls.update();sync=false;render(o);
}
function chooseView(id){state.view=id;const v=views.find(x=>x.id===id);state.projection=v.ortho?'orthographic':'perspective';state.selected=null;state.isolate=false;for(const o of scenes.values())if(o.ready&&o.wrap.style.display!=='none')applyView(o);updateVisibility();renderPanel();updateControls();}
const dimsFor=m=>{const d=m.max.map((x,i)=>Math.round((x-m.min[i])*1000));return [d[0],d[2],d[1]]};
function getCabinet(){const v=state.version==='existing'?'existing':'proposed';return manifest?.[v]?.cabinetry?.[state.selected]}
function selectCab(id,iso=true){state.selected=id;state.isolate=iso;state.dims=true;state.tab='inspect';for(const o of scenes.values())if(o.ready&&o.wrap.style.display!=='none')applyView(o);updateVisibility();updateControls();renderPanel();}
function updateVisibility(){
 for(const o of scenes.values()){
  if(!o.ready)continue;
  o.group.traverse(x=>{if(!x.isMesh)return;const cat=x.userData.category||'';const arch=/Clinic Study - (Walls|Beams|Glass partitions|Metal frames)/.test(cat);x.visible=(!state.isolate||cat===state.selected)&&(!state.walls||!arch);});
  createDims(o);render(o);
 }
}
function createDims(o){
 o.measures.clear();for(const e of o.labels)e.el.remove();o.labels=[];
 if(!state.dims||o.wrap.style.display==='none')return;
 let data=state.selected?manifest[o.version].cabinetry[state.selected]:null;
 if(state.selected&&!data)return;
 if(!data){const b=new THREE.Box3().setFromObject(o.group);if(b.isEmpty())return;data={min:b.min.toArray(),max:b.max.toArray()};}
 const min=V(data.min),max=V(data.max),pad=state.selected?.13:.28, color=0x785494,mat=new THREE.LineBasicMaterial({color,depthTest:false,transparent:true,opacity:.95});
 const edges=[
  {a:[min.x,min.y-pad,max.z+pad],b:[max.x,min.y-pad,max.z+pad],t:dimsFor(data)[0]+' mm W'},
  {a:[max.x+pad,min.y-pad,min.z],b:[max.x+pad,min.y-pad,max.z],t:dimsFor(data)[1]+' mm D'},
  {a:[max.x+pad,min.y,min.z-pad],b:[max.x+pad,max.y,min.z-pad],t:dimsFor(data)[2]+' mm H'}
 ];
 for(const e of edges){const a=V(e.a),b=V(e.b),mid=a.clone().add(b).multiplyScalar(.5),g=new THREE.BufferGeometry().setFromPoints([a,b]);const line=new THREE.Line(g,mat);line.renderOrder=100;o.measures.add(line);const el=document.createElement('div');el.className='dim-label';el.textContent=e.t;$('#measurements').append(el);o.labels.push({el,pos:mid});}
}
function updateLabels(o){const rect=o.wrap.getBoundingClientRect(),r=$('#scene').getBoundingClientRect();for(const x of o.labels){const p=x.pos.clone().project(o.camera);x.el.style.left=(rect.left-r.left+(p.x+1)*rect.width/2)+'px';x.el.style.top=(rect.top-r.top+(-p.y+1)*rect.height/2)+'px';x.el.style.display=(Math.abs(p.x)>1||Math.abs(p.y)>1||p.z>1||o.wrap.style.display==='none')?'none':'block';}}
function updateControls(){
 $$('[data-version]').forEach(b=>b.classList.toggle('active',b.dataset.version===state.version));$$('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===state.tab));$('#dimensions').setAttribute('aria-pressed',state.dims);$('#walls').setAttribute('aria-pressed',state.walls);$('#quality').setAttribute('aria-pressed',state.quality);$('#measure-key').hidden=!state.dims;$('#view-name').textContent=state.isolate&&getCabinet()?getCabinet().label:(views.find(x=>x.id===state.view)?.name||'Overall clinic');$('#projection-label').textContent=(state.projection==='orthographic'?'Orthographic':'Perspective')+' · '+(state.version==='compare'?'Comparison':state.version==='existing'?'Existing':'Proposed');
}
function renderPanel(){
 if(!manifest)return;updateControls();const node=$('#panel-content');
 if(state.tab==='views'){
 node.innerHTML='<div class="group"><h2>Explore the clinic</h2><p>Select a saved view to focus the model.</p><div class="segmented"><button data-proj="perspective" class="'+(state.projection==='perspective'?'active':'')+'">Perspective</button><button data-proj="orthographic" class="'+(state.projection==='orthographic'?'active':'')+'">Orthographic</button></div><div class="section-label">Saved views</div><div class="view-list">'+views.map(v=>'<button data-view="'+v.id+'" class="'+(state.view===v.id&&!state.isolate?'active':'')+'"><span class="shape">'+v.icon+'</span>'+v.name+'</button>').join('')+'</div></div><div class="info-box">Ceilings are omitted to make the interior visible. Use <strong>Hide walls</strong> for a clearer plan or rotate inside the room.</div>';$$('[data-view]').forEach(b=>b.onclick=()=>chooseView(b.dataset.view));$$('[data-proj]').forEach(b=>b.onclick=()=>{state.projection=b.dataset.proj;if(views.find(v=>v.id===state.view)?.ortho&&state.projection==='perspective')state.view='overall';for(const o of scenes.values())if(o.ready&&o.wrap.style.display!=='none')applyView(o);renderPanel();});return;
 }
 if(state.tab==='inspect'){
 let version=state.version==='existing'?'existing':'proposed',items=manifest[version].cabinetry,m=getCabinet();let selection=m?'<div class="group"><div class="section-label">Selected assembly</div><h3>'+m.label+'</h3><div class="metrics">'+dimsFor(m).map((x,i)=>'<div><strong>'+x.toLocaleString()+'</strong><small>'+['Width X','Depth Y','Height Z'][i]+' mm</small></div>').join('')+'</div><p>'+m.parts+' Rhino components · modeled outer envelope including hardware; verify actual fabrication dimensions.</p><button class="full-btn '+(state.isolate?'active':'')+'" id="isolate-toggle">'+(state.isolate?'Show complete clinic':'Isolate assembly')+'</button><button class="full-btn" id="clear-selection">Clear selection</button></div>':'<p>Select a cabinet from the list or tap it in the model.</p>';node.innerHTML='<h2>Cabinetry inspection</h2>'+selection+'<div class="section-label">'+(version==='existing'?'Existing assemblies':'Proposed assemblies')+'</div>'+Object.entries(items).map(([k,v])=>'<button class="cab-row '+(state.selected===k?'active':'')+'" data-cab="'+k+'"><strong>'+v.label+'</strong><small>'+dimsFor(v).join(' × ')+' mm</small></button>').join('')+'<div class="info-box">Dimensions are Rhino-derived bounding envelopes along model axes, not certified survey or fabrication drawings.</div>';$$('[data-cab]').forEach(b=>b.onclick=()=>selectCab(b.dataset.cab));if(m){$('#isolate-toggle').onclick=()=>{state.isolate=!state.isolate;for(const o of scenes.values())if(o.ready&&o.wrap.style.display!=='none')applyView(o);updateVisibility();renderPanel();};$('#clear-selection').onclick=()=>{state.selected=null;state.isolate=false;updateVisibility();renderPanel();for(const o of scenes.values())if(o.ready&&o.wrap.style.display!=='none')applyView(o);};}return;
 }
 const completed=tasks.filter(t=>state.completed.has(t.id)).length, areas=[...new Set(tasks.map(t=>t.area))];const f=tasks.filter(t=>(state.filter==='all'||t.area===state.filter)&&(state.priority==='all'||String(t.p)===state.priority)&&(!state.onlyOpen||!state.completed.has(t.id)));node.innerHTML='<h2>Renovation tracker</h2><p>'+completed+' of '+tasks.length+' tasks marked complete. Priorities are proposed and subject to site verification.</p><div class="progress"><div style="width:'+completed/tasks.length*100+'%"></div></div><div class="filter"><select id="area-filter" aria-label="Filter by area"><option value="all">All areas</option>'+areas.map(a=>'<option '+(state.filter===a?'selected':'')+'>'+a+'</option>').join('')+'</select><select id="priority-filter" aria-label="Filter by priority"><option value="all">All priorities</option>'+[0,1,2,3].map(p=>'<option value="'+p+'" '+(state.priority===String(p)?'selected':'')+'>P'+p+'</option>').join('')+'</select></div><label style="font-size:13px"><input id="only-open" type="checkbox" '+(state.onlyOpen?'checked':'')+'> Show outstanding only</label><div class="group">'+f.map(t=>'<article class="task '+(state.completed.has(t.id)?'done':'')+'"><div class="task-title"><input type="checkbox" data-done="'+t.id+'" '+(state.completed.has(t.id)?'checked':'')+' aria-label="Mark '+t.name+' complete"><strong>'+t.name+'</strong></div><div class="meta"><span class="tag p'+t.p+'">P'+t.p+'</span><span class="tag">'+t.area+'</span></div><p><strong>Existing:</strong> '+t.before+'<br><strong>Proposed:</strong> '+t.after+'<br><strong>Verify:</strong> '+t.verify+'</p><button data-focus="'+t.id+'">View in model</button></article>').join('')+(f.length?'':'<p>No matching tasks.</p>')+'</div><button id="export-tasks" class="full-btn">Export checklist (.csv)</button><div class="info-box">Task progress is saved on this browser only. Contractor sequencing and scope are not yet approved.</div>';
 $('#area-filter').onchange=e=>{state.filter=e.target.value;renderPanel();};$('#priority-filter').onchange=e=>{state.priority=e.target.value;renderPanel();};$('#only-open').onchange=e=>{state.onlyOpen=e.target.checked;renderPanel();};$$('[data-done]').forEach(b=>b.onchange=()=>{b.checked?state.completed.add(b.dataset.done):state.completed.delete(b.dataset.done);localStorage.setItem('brioso-completed',JSON.stringify([...state.completed]));renderPanel();});$$('[data-focus]').forEach(b=>b.onclick=async()=>{let t=tasks.find(x=>x.id===b.dataset.focus);if(state.version==='existing')await switchVersion('proposed');chooseView(t.view);if(t.cab&&manifest.proposed.cabinetry[t.cab])selectCab(t.cab,false);if(matchMedia('(max-width: 800px)').matches)$('#panel').classList.remove('open');});$('#export-tasks').onclick=()=>{const esc=s=>'"'+String(s).replaceAll('"','""')+'"';const lines=[['Priority','Area','Task','Existing','Proposed','Verify','Status'],...tasks.map(t=>['P'+t.p,t.area,t.name,t.before,t.after,t.verify,state.completed.has(t.id)?'Complete':'Outstanding'])].map(a=>a.map(esc).join(',')).join('\r\n');const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([lines],{type:'text/csv'}));link.download='brioso-dent-renovation-checklist.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);};
}
$$('[data-version]').forEach(b=>b.onclick=()=>switchVersion(b.dataset.version));$$('[data-tab]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.tab;renderPanel();});
$('#mobile-nav').onclick=()=>$('#panel').classList.toggle('open');$('#home').onclick=()=>chooseView('overall');$('#dimensions').onclick=()=>{state.dims=!state.dims;updateVisibility();updateControls()};$('#walls').onclick=()=>{state.walls=!state.walls;updateControls();updateVisibility()};$('#quality').onclick=()=>{state.quality=!state.quality;for(const s of scenes.values()){s.renderer.setPixelRatio(Math.min(devicePixelRatio,state.quality?1.6:1));s.renderer.shadowMap.enabled=state.quality;s.sun.castShadow=state.quality;resize(s);render(s);}updateControls();};
async function boot(){try{[manifest,tasks]=await Promise.all([fetch('./manifest.json?v=local4').then(r=>r.json()),fetch('./changes.json').then(r=>r.json())]);renderPanel();await switchVersion('proposed');}catch(e){$('#loading').hidden=true;$('#scene-error').hidden=false;$('#scene-error').textContent='Unable to initialize the viewer: '+e.message;console.error(e);}}
if(location.hostname==='localhost'||location.hostname==='127.0.0.1'){
 window.briosoPreview={scenes,state,chooseView,selectCab,render,switchVersion};
}
boot();

