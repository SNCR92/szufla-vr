/* Szufla VR: moduł letni. Te same podwórka bez śniegu, a w garażu cztery narzędzia:
   wykaszarka spalinowa, nożyce do żywopłotu, miotła i szpadel.
   Moduł dostaje z gry obiekt G (scena, materiały, fizyka gruntu, stan) i sam nie sięga po nic innego. */
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const NAZWA={kosa:'Wykaszarka',nozyce:'Nożyce',miotla:'Miotła',szpadel:'Szpadel'};
const TOOLS=['kosa','nozyce','miotla','szpadel'];
const TASKS={1:['kosa'],2:['nozyce'],3:['miotla'],4:['szpadel'],5:['kosa','nozyce','miotla','szpadel']};
const TASKNAME={kosa:'Trawa',nozyce:'Żywopłot',miotla:'Chodnik',szpadel:'Dołki'};
const GROW={lekko:{g:.13,h:.09,l:220},srednio:{g:.24,h:.15,l:380},dzungla:{g:.42,h:.24,l:560}};
const BASE=.4,CUT=.045,DONE=.078;                 /* poziom gruntu w mapie wysokości, wysokość skoszonej trawy */
const LAWNZ={us:7.2,pl:6.5,de:6.5,uk:5.9};

export function createSummer(G){
 const {V,rnd,clamp,mix,M,U,N,CELL,X0,Z0,Hs,idx,hAt,fbm,h2,cfg,scene,shovel,bladeG}=G;
 const grass=new Float32Array(N*N),lawn=new Uint8Array(N*N),hard=new Uint8Array(N*N);
 const gD=new Uint8Array(N*N*4),gT=new T.DataTexture(gD,N,N,T.RGBAFormat,T.UnsignedByteType);gT.minFilter=gT.magFilter=T.LinearFilter;
 const rows=new Uint8Array(N);let gFull=true,gDirty=true;gT.onUpdate=()=>{rows.fill(0);gFull=false};
 const setG=(k,v)=>{grass[k]=v;gD[k*4]=clamp(v*510,0,255);rows[k/N|0]=1;gDirty=true};
 const S={gT:{value:gT},uSoil:{value:null}};
 let tool=null,tasks=[],prog={},total=0,left=0,holes=[],heap=null,racks=[],rackG=null,sprigs=null,sprig=[],spLeft=0,bits=null,maxOn=1,onPav=0,label=[];
 let phase='',pt=0,prevAct=false,open=0,snipT=0,swing=0,hum=null,rev=0,spin=null,lastTip=null,sndAt=0;

 /* ---------- MATERIAŁY ---------- */
 let lawnM,tuftM,sprigM;
 function mats(){if(lawnM)return;S.uSoil.value=M.ziemia.map;
  const tex=(t,k)=>{const q=t.clone();q.repeat.set(k,k);q.needsUpdate=true;return q};
  lawnM=G.fast?new T.MeshLambertMaterial({map:tex(M.trawaL.map,16/1.3)}):new T.MeshStandardMaterial({map:tex(M.trawaL.map,16/1.3),normalMap:tex(M.trawaL.normalMap,16/1.3),roughness:1});
  lawnM.onBeforeCompile=s=>{Object.assign(s.uniforms,{uH:U.uH,uHint:U.uHint,uTime:U.uTime,...S});
   s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform sampler2D uH;varying vec2 vG;').replace('#include <begin_vertex>','#include <begin_vertex>\nvG=uv;transformed.y+=texture2D(uH,uv).r-.4;');
   s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
uniform sampler2D uH,gT,uSoil;uniform float uHint,uTime;varying vec2 vG;float hh(vec2 u){return texture2D(uH,u).r;}`)
   .replace('#include <map_fragment>',`#include <map_fragment>
 vec4 H0=texture2D(uH,vG),G0=texture2D(gT,vG);float dh=H0.r-.4;if(G0.a>.5&&dh<.006)discard;
 float so=max(smoothstep(.008,.03,abs(dh)),smoothstep(.12,.4,H0.b));
 vec3 soil=texture2D(uSoil,vG*14.5).rgb;diffuseColor.rgb*=mix(1.12,.62,clamp(G0.r*2.4,0.,1.));
 diffuseColor.rgb=mix(diffuseColor.rgb,soil,so)*mix(1.,.42,smoothstep(.02,.32,-dh));
 float rg=smoothstep(.12,.42,G0.b)*smoothstep(.9,.58,G0.b);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.3,.03),rg*.9);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.42,.06),step(.11,G0.r)*G0.g*uHint*(.5+.3*sin(uTime*4.)));`)
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
 {float e=.003;vec2 gr=vec2(hh(vG+vec2(e,0.))-hh(vG-vec2(e,0.)),hh(vG+vec2(0.,e))-hh(vG-vec2(0.,e)))/(e*32.);
 vec3 wn=inverseTransformDirection(normal,viewMatrix);wn.xz-=gr;normal=normalize((viewMatrix*vec4(normalize(wn),0.)).xyz);}`)};
  const blade=(()=>{const c=document.createElement('canvas');c.width=128;c.height=128;const g=c.getContext('2d');for(let i=0;i<46;i++){const x=6+Math.random()*116,h=60+Math.random()*66,b=rnd(18,-18),w=2.2+Math.random()*2.6,v=150+Math.random()*90;g.fillStyle=`rgb(${v*.62|0},${v|0},${v*.34|0})`;g.beginPath();g.moveTo(x-w,128);g.quadraticCurveTo(x-w*.6+b*.3,128-h*.5,x+b,128-h);g.quadraticCurveTo(x+w*.6+b*.3,128-h*.5,x+w,128);g.fill()}const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t})();
  tuftM=G.fast?new T.MeshLambertMaterial({map:blade,alphaTest:.35,side:T.DoubleSide,color:'#c9c79e'}):new T.MeshStandardMaterial({map:blade,alphaTest:.35,side:T.DoubleSide,roughness:.9,color:'#c9c79e'});
  tuftM.onBeforeCompile=s=>{Object.assign(s.uniforms,{uH:U.uH,uTime:U.uTime,...S});
   s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform sampler2D uH,gT;uniform float uTime;varying float vK;').replace('#include <begin_vertex>',`#include <begin_vertex>
 vec2 rt=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xz;vec2 gu=(rt-vec2(-8.,-7.))/16.;float gh=texture2D(gT,gu).r*.5,dg=texture2D(uH,gu).r-.4;vK=position.y;
 transformed.y*=gh*1.3;transformed.x+=sin(uTime*1.7+rt.x*1.3+rt.y*.8)*.2*gh*vK*vK;if(gh<.08||abs(dg)>.02)transformed=vec3(0.,-60.,0.);`);
   if(G.fast)G.NF(s);
   s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float vK;').replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb*=mix(.42,1.15,vK);')};
  const st=(()=>{const c=document.createElement('canvas');c.width=64;c.height=128;const g=c.getContext('2d');g.strokeStyle='#7a8f3c';g.lineWidth=4;g.beginPath();g.moveTo(32,128);g.lineTo(32,14);g.stroke();for(let i=0;i<9;i++){const y=118-i*12.5,L=20-i*1.1;for(const s of[-1,1]){g.save();g.translate(32,y);g.rotate(s*(.62+i*.03)-(s<0?Math.PI:0)*0);g.fillStyle=['#a5cf4e','#8fbf3f','#b9da66'][(i+(s>0))%3];g.beginPath();g.ellipse(s*L*.62,-L*.34,L*.62,L*.27,-s*.55,0,7);g.fill();g.restore()}}g.fillStyle='#c6e276';g.beginPath();g.ellipse(32,12,6,12,0,0,7);g.fill();const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t})();
  sprigM=G.lite1(new T.MeshStandardMaterial({map:st,alphaTest:.35,side:T.DoubleSide,roughness:.8,color:'#e6f2c8'}))}

 /* ---------- PODWÓRKO LATEM ---------- */
 const cross=(w)=>{const a=[0,1].map(i=>{const g=new T.PlaneGeometry(w,1);g.translate(0,.5,0);g.rotateY(i*Math.PI/2);const n=g.attributes.normal;for(let q=0;q<4;q++)n.setXYZ(q,0,1,0);return g.toNonIndexed()});return mergeGeometries(a)};
 function build(group){mats();const lay=G.layC,cols=G.cols,beds=G.beds,LQ=G.LQ,y=cfg.yard;
  lawn.fill(0);hard.fill(0);const list=[];
  for(let j=2;j<N-2;j++)for(let i=2;i<N-2;i++){const k=j*N+i,x=X0+(i+.5)*CELL,z=Z0+(j+.5)*CELL;hard[k]=lay[k]>.45?1:0;gD[k*4+3]=lay[k]*255;
   if(lay[k]>.05||Math.abs(x)>7.7||z>LAWNZ[y])continue;if(cols.some(b=>x>b[0]-.1&&x<b[2]+.1&&z>b[1]-.1&&z<b[3]+.1)||beds.some(b=>x>b[0]-.04&&x<b[1]+.04&&z>b[2]-.04&&z<b[3]+.04))continue;lawn[k]=1}
  for(const b of cols)for(let z=b[1];z<b[3];z+=CELL)for(let x=b[0];x<b[2];x+=CELL){const k=idx(x,z);if(k>=0)hard[k]=1}
  const lm=new T.Mesh(G.gridGeo,lawnM);lm.receiveShadow=true;lm.frustumCulled=false;group.add(lm);
  const st=LQ?.17:.115,pts=[];for(let z=-5.5;z<LAWNZ[y];z+=st)for(let x=-7.7;x<7.7;x+=st){const a=x+rnd(st*.45,-st*.45),b=z+rnd(st*.45,-st*.45),k=idx(a,b);if(k>=0&&lawn[k])pts.push([a,b])}
  const tg=cross(LQ?.34:.25),tm=new T.InstancedMesh(tg,tuftM,pts.length),m=new T.Matrix4(),q=new T.Quaternion(),up=V(0,1,0);pts.forEach((a,i)=>{const s=rnd(1.25,.8);tm.setMatrixAt(i,m.compose(V(a[0],0,a[1]),q.setFromAxisAngle(up,rnd(6.28)),V(s,1,s)))});tm.frustumCulled=false;tm.receiveShadow=true;group.add(tm);
  /* pędy żywopłotu wystające poza właściwy kształt */
  sprig=[];const sp=LQ?.15:.13;for(const[x0,x1,z0,z1,h,side]of G.HEDGE[y]){const put=(p,n)=>{if(fbm(p.x*.11+.3,p.z*.11+p.y*.1+.2,8,2)>.33)sprig.push({p,n,e:0})};
   for(let x=x0+.06;x<x1;x+=sp)for(let z=z0+.06;z<z1;z+=sp)put(V(x+rnd(.03,-.03),h-.05,z+rnd(.03,-.03)),V(rnd(.25,-.25),1,rnd(.25,-.25)).normalize());
   for(let yy=.28;yy<h-.05;yy+=sp){for(const f of side)if(f==='E'||f==='W')for(let z=z0+.06;z<z1;z+=sp)put(V(f==='E'?x1-.05:x0+.05,yy,z),V(f==='E'?1:-1,rnd(.35,-.1),rnd(.25,-.25)).normalize());else for(let x=x0+.06;x<x1;x+=sp)put(V(x,yy,f==='S'?z1-.05:z0+.05),V(rnd(.25,-.25),rnd(.35,-.1),f==='S'?1:-1).normalize())}}
  sprigs=new T.InstancedMesh(cross(.13),sprigM,sprig.length);sprigs.frustumCulled=false;sprigs.castShadow=!LQ;group.add(sprigs);
  /* liście i ścinki */
  const lg=new T.BufferGeometry();lg.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,0,.12,-.28,.5,0,0,-.5,0,0,.5,0,0,0,.12,.28],3));lg.computeVertexNormals();
  bits=new T.InstancedMesh(lg,G.bitM??=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.8}),MAXB);bits.frustumCulled=false;bits.receiveShadow=true;bits.instanceColor=new T.InstancedBufferAttribute(new Float32Array(MAXB*3),3);group.add(bits);
  /* wieszak w garażu */
  racks=[];label=[];rackG=new T.Group();group.add(rackG);TOOLS.forEach((k,i)=>{const[x,z]=G.racks[i],g=model(k).all,L=LEN[k];g.rotation.set(-Math.PI/2,0,-Math.PI/2,'YXZ');g.rotation.set(-Math.PI/2,-Math.PI/2,0,'YXZ');const gy=k==='nozyce'?1.45:k==='szpadel'?1.45:k==='miotla'?1.75:1.75;g.position.set(x,gy,z);rackG.add(g);
   const c=document.createElement('canvas');c.width=256;c.height=64;const s=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c),toneMapped:false,fog:false,depthTest:true}));s.material.map.colorSpace=T.SRGBColorSpace;s.scale.set(.5,.125,1);s.position.set(x-.12,2.14,z);rackG.add(s);racks.push({k,g,x,z,y:gy,s,c,home:[x,gy,z]})});belt=false;hover=[];beams=[0,1].map(()=>{const b=new T.Mesh(new T.CylinderGeometry(.004,.0015,1,6),new T.MeshBasicMaterial({color:'#ff5a1f',transparent:true,opacity:.8}));b.geometry.translate(0,.5,0);b.visible=false;rackG.add(b);return b});labels()}
 let belt=false,hover=[],beams=[],lock=false,fresh=true;
 function labels(){for(const r of racks){const hv=hover.includes(r.k);r.g.scale.setScalar(hv?1.08:1);{const w=(hv?.68:.5)*(belt?.55:1);r.s.scale.set(w,w/4,1)}r.s.visible=!belt||tool!==r.k;const g=r.c.getContext('2d'),need=hv||tasks.includes(r.k)&&(prog[r.k]||0)<1;g.fillStyle=need?'#e8400c':'#1c1a22';g.fillRect(0,0,256,64);g.fillStyle='#fff';g.font='700 36px Rubik,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText((hv?'Weź: ':'')+NAZWA[r.k],128,34,244);r.s.material.map.needsUpdate=true;r.g.visible=tool!==r.k}}

 /* ---------- NARZĘDZIA ---------- */
 const LEN={kosa:1.45,nozyce:.3,miotla:1.25,szpadel:.92},TILT={kosa:.62,nozyce:0,miotla:.8,szpadel:.22},BL={kosa:{w:.12,d:.12,cap:0},nozyce:{w:.04,d:.3,cap:0},miotla:{w:.44,d:.05,cap:0},szpadel:{w:.2,d:.29,cap:.0125}};
 const GRIP={kosa:'brak',nozyce:'brak',miotla:'brak',szpadel:'D'};
 const mat=(c,r=.5,m=0)=>new T.MeshStandardMaterial({color:c,roughness:r,metalness:m});
 function model(k){const all=new T.Group(),head=new T.Group(),L=LEN[k],P=(g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0,to=all)=>{const q=new T.Mesh(g,m);q.position.set(x,y,z);q.rotation.set(rx,ry,rz);to.add(q);return q},rod=(r,a,b,m,y=0)=>P(new T.CylinderGeometry(r,r,b-a,14),m,0,y,-(a+b)/2,Math.PI/2),bl=mat('#1d1e21',.75),st=mat('#c3c8cd',.32,.8),or=mat('#e8500f',.42),wd=new T.MeshStandardMaterial({map:M.drewno.map,normalMap:M.drewno.normalMap,color:'#ffe2b8',roughness:.6});
  if(k==='kosa'){rod(.0145,0,L+.04,mat('#b9bec3',.35,.8));rod(.021,.02,.24,bl);P(new T.BoxGeometry(.15,.17,.17),or,0,-.02,.13);P(new T.BoxGeometry(.13,.05,.13),bl,0,.085,.13);P(new T.CylinderGeometry(.055,.055,.03,20),bl,0,-.02,.23,Math.PI/2);P(new T.BoxGeometry(.13,.06,.11),mat('#f1f1ec',.4),0,-.125,.13);P(new T.CylinderGeometry(.02,.02,.09,12),st,.09,.0,.15,0,0,Math.PI/2);
   P(new T.TorusGeometry(.085,.012,8,20,Math.PI*1.25),bl,0,.07,-.52,0,0,-.4);P(new T.BoxGeometry(.03,.045,.05),bl,0,0,-.52);
   P(new T.CylinderGeometry(.045,.055,.05,18),bl,0,.045,-.06,0,0,0,head);P(new T.CylinderGeometry(.03,.02,.07,14),st,0,.1,-.05,.3,0,0,head);const gd=P(new T.CylinderGeometry(.17,.19,.05,22,1,true,Math.PI*.62,Math.PI*.76),mat('#e8500f',.5),0,.085,-.04,0,0,0,head);gd.material.side=T.DoubleSide;
   const sp=P(new T.CircleGeometry(.23,28),new T.MeshBasicMaterial({color:'#dfe6cf',transparent:true,opacity:.0,depthWrite:false,side:T.DoubleSide}),0,.03,-.06,-Math.PI/2,0,0,head);head.userData.spin=sp}
  else if(k==='miotla'){rod(.0135,0,L+.02,wd);P(new T.SphereGeometry(.017,12,8),wd);P(new T.BoxGeometry(.44,.035,.06),mat('#a8322a',.5),0,.135,-.025,0,0,0,head);P(new T.CylinderGeometry(.02,.024,.08,12),mat('#a8322a',.5),0,.165,-.01,.6,0,0,head);
   const a=[];for(let i=0;i<30;i++)for(let j=0;j<4;j++){const g=new T.CylinderGeometry(.0055,.0035,.125,4);g.rotateZ((i/29-.5)*.35);g.rotateX((j/3-.5)*.5);g.translate((i/29-.5)*.43,.06,-.025+(j/3-.5)*.06);a.push(g)}P(mergeGeometries(a),mat('#d9b35a',.9),0,0,0,0,0,0,head)}
  else if(k==='szpadel'){rod(.0165,0,L+.05,wd);P(new T.TorusGeometry(.05,.011,8,20,Math.PI),bl,0,0,.03,-Math.PI/2,0,Math.PI);P(new T.CylinderGeometry(.014,.014,.11,10),bl,0,0,.03,0,0,Math.PI/2);
   const g=new T.PlaneGeometry(.2,.29,10,10);g.rotateX(-Math.PI/2);g.translate(0,0,-.145);const p=g.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i)/.1;p.setY(i,.014*x*x);if(p.getZ(i)<-.2)p.setZ(i,p.getZ(i)+.035*x*x*((-p.getZ(i)-.2)/.09))}g.computeVertexNormals();const b=mat('#8d959b',.34,.85);b.side=T.DoubleSide;P(g,b,0,0,0,0,0,0,head);P(new T.BoxGeometry(.2,.012,.02),b,0,.006,-.006,0,0,0,head);P(new T.CylinderGeometry(.021,.028,.16,12),b,0,.012,-.03,Math.PI/2-.22,0,0,head)}
  else{const half=s=>{const h=new T.Group();h.position.z=-.3;const q=(g,m,x,y,z,rx=0,ry=0,rz=0)=>P(g,m,x,y,z,rx,ry,rz,h);const b=new T.Shape();b.moveTo(-.014,0);b.lineTo(.02,0);b.lineTo(.004,.33);b.lineTo(-.006,.33);const e=new T.ExtrudeGeometry(b,{depth:.004,bevelEnabled:false});e.rotateX(-Math.PI/2);if(s<0)e.scale(-1,1,1),e.index||flip(e);q(e,mat('#d3d8dc',.22,.9),0,s*.003,0);q(new T.CylinderGeometry(.008,.009,.12,10),st,s*.018,0,.06,Math.PI/2,0,0);q(new T.CylinderGeometry(.015,.013,.2,12),or,s*.026,0,.2,Math.PI/2,0,0);all.add(h);return h};all.userData.a=half(1);all.userData.b=half(-1);P(new T.CylinderGeometry(.011,.011,.022,12),bl,0,0,-.3)}
  head.position.set(0,k==='nozyce'?0:-.01,-L);head.rotation.x=TILT[k];all.add(head);all.traverse(o=>{if(o.isMesh)o.castShadow=!G.xr});return{all,head}}
 const flip=g=>{const a=g.attributes.position.array;for(let i=0;i<a.length;i+=9)for(let c=0;c<3;c++){const t=a[i+3+c];a[i+3+c]=a[i+6+c];a[i+6+c]=t}g.computeVertexNormals()};
 let cur=null;
 function equip(k){tool=k;if(!k)fresh=true;phase='';prevAct=false;G.dropLoad();shovel.clear();bladeG.clear();cur=null;if(k){const m=model(k);cur=m.all;const h=m.head;cur.remove(h);bladeG.position.copy(h.position);bladeG.rotation.copy(h.rotation);while(h.children.length)bladeG.add(h.children[0]);spin=h.userData.spin||null;shovel.add(cur,bladeG);G.setTool(LEN[k],BL[k]);if(k==='szpadel')G.addLump();G.floorY=k==='szpadel'?-BASE+.04:0;shovel.traverse(o=>{if(o.isMesh)o.castShadow=!G.xr});G.sfx('klik');G.buzz(.6,60);G.begin();const tp=TIP()[k];G.say(tp);setTimeout(()=>{if(G.msg()===tp)G.say('')},9000)}shovel.visible=!!k;G.touchLabel(k?{kosa:'Koś',nozyce:'Tnij',miotla:'Zamiataj',szpadel:'Kop'}[k]:'Weź');labels()}
 const XT=' B lub Y: zmiana narzędzia.',TIP=()=>G.xr?{kosa:'Prawy spust to gaz. Prowadź głowicę nisko nad trawą, na boki.'+XT,nozyce:'Przyłóż ostrza do wystających pędów i ściskaj prawy spust.'+XT,miotla:'Oprzyj włosie o chodnik i zamiataj ruchem rąk na trawnik.'+XT,szpadel:'Wbij szpadel w zaznaczone koło, podważ ziemię i przenieś ją na kupkę.'+XT}
  :{kosa:'Trzymaj przycisk i idź przez wysoką trawę.',nozyce:'Podejdź do żywopłotu, wyceluj w pędy i trzymaj przycisk.',miotla:'Trzymaj przycisk i spychaj liście z chodnika na trawnik.',szpadel:'Patrz na zaznaczone koło i naciśnij: wykop. Potem spójrz na kupkę i naciśnij: wysyp.'};

 /* ---------- LIŚCIE I ŚCINKI ---------- */
 const MAXB=1500,bit=[];for(let i=0;i<MAXB;i++)bit.push({p:V(0,-9,0),v:V(),r:0,t:0,s:[.05,.05],on:0,rest:1,live:0});let bi=0,bitsDirty=true;const col=new T.Color(),bm=new T.Matrix4(),bq=new T.Quaternion(),be=new T.Euler();
 const LEAF=['#c9862b','#a8611f','#d9b23c','#7f8f35','#b5482a'],CLIP=['#6f9c3a','#85b04a','#5c8730'];
 const pave=(x,z)=>{const k=idx(x,z);return k>=0&&G.layC[k]>.5&&z>G.GAR[cfg.yard][2]&&z<8.4?1:0};
 function addBit(p,v,kind){let b,i;for(let q=0;q<24;q++){i=bi=(bi+1)%MAXB;b=bit[i];if(!b.live||(b.rest&&!b.on))break}if(b.live&&b.on)return;b.live=1;b.rest=0;b.on=0;b.p.copy(p);b.v.copy(v);b.r=rnd(6.28);b.t=rnd(6.28);b.s=kind==='trawa'?[rnd(.075,.04),rnd(.018,.01)]:kind==='pęd'?[rnd(.07,.045),rnd(.05,.03)]:[rnd(.095,.06),rnd(.085,.055)];const c=kind==='liść'?LEAF:CLIP;col.set(c[Math.floor(Math.random()*c.length)]);bits.instanceColor.setXYZ(i,col.r,col.g,col.b);bits.instanceColor.needsUpdate=true}
 function land(b){b.rest=1;b.v.set(0,0,0);b.t=rnd(.25,-.25);const o=pave(b.p.x,b.p.z);b.on=o}
 function stepBits(dt){const w=.25;for(let i=0;i<MAXB;i++){const b=bit[i];if(!b.live||b.rest)continue;bitsDirty=true;b.v.y-=6*dt;const d=Math.max(0,1-2.6*dt);b.v.x=b.v.x*d+w*dt;b.v.z*=d;b.v.y*=Math.max(0,1-1.8*dt);b.p.addScaledVector(b.v,dt);b.r+=dt*4;b.t+=dt*5;const g=hAt(b.p.x,b.p.z)+.008;if(b.p.y<g&&b.v.y<0){b.p.y=g;land(b)}}
  if(!bitsDirty)return;bitsDirty=false;let n=0;for(let i=0;i<MAXB;i++){const b=bit[i];if(b.live&&b.rest)n+=b.on;bits.setMatrixAt(i,b.live?bm.compose(b.p,bq.setFromEuler(be.set(b.t,b.r,b.rest?0:b.t*.6,'YXZ')),V(b.s[0],b.s[0],b.s[1]*1.6)):bm.makeScale(0,0,0))}bits.instanceMatrix.needsUpdate=true;onPav=n;maxOn=Math.max(maxOn,n)}

 /* ---------- PRACA NARZĘDZI ---------- */
 const tipW=(x=0,y=0,z=0)=>bladeG.localToWorld(V(x,y,z));
 let gasT=-9;function mow(dt,gas){if(gas)gasT=G.time();const c=tipW(0,.03,-.06),g=hAt(c.x,c.z),R=.25;rev+=((gas?1:.12)-rev)*Math.min(1,dt*7);if(spin)spin.material.opacity=gas?.28:0;if(!gas)return;const top=Math.max(CUT,c.y-g-.045);let n=0;const m=Math.ceil(R/CELL);
  const ci=Math.floor((c.x-X0)/CELL),cj=Math.floor((c.z-Z0)/CELL);for(let j=-m;j<=m;j++)for(let i=-m;i<=m;i++){if((i*i+j*j)*CELL*CELL>R*R)continue;const a=ci+i,b=cj+j;if(a<2||b<2||a>=N-2||b>=N-2)continue;const k=b*N+a,h=grass[k];if(h<=top+.004)continue;const nh=Math.max(CUT,top);if(h>DONE&&nh<=DONE)left--;setG(k,nh);n++;if(Math.random()<(G.LQ?.022:.04)){const q=rnd(6.28);addBit(V(X0+(a+.5)*CELL,g+.06,Z0+(b+.5)*CELL),V(Math.cos(q)*rnd(2.4,.6),rnd(1.9,.7),Math.sin(q)*rnd(2.4,.6)),'trawa')}}
  if(n){G.buzz(.35,24);if(G.time()-sndAt>.12){sndAt=G.time();G.sweep('bandpass',2600,1500,.8,.12,.1)}}else G.buzz(.14,20)}
 function broom(dt){const c=tipW(0,.02,-.025),g=hAt(c.x,c.z);if(!lastTip||lastTip.distanceTo(c)>.9){lastTip=c.clone();return}const m=c.clone().sub(lastTip);lastTip.copy(c);m.y=0;const l=m.length();if(c.y-g>.06||l<.0006)return;
  const ax=V(1,0,0).transformDirection(bladeG.matrixWorld).setY(0).normalize(),fx=V(ax.z,0,-ax.x),mv=m.dot(fx),n=Math.max(1,Math.ceil(l/.07));let hit=0;
  for(const b of bit){if(!b.live||b.p.y>g+.2)continue;const dx=b.p.x-c.x+m.x,dz=b.p.z-c.z+m.z;/* względem początku ruchu */let best=9;for(let s=0;s<=n;s++){const t=s/n,x=dx-m.x*t,z=dz-m.z*t,u=x*ax.x+z*ax.z,v=x*fx.x+z*fx.z;if(Math.abs(u)<.24&&Math.abs(v)<.085){best=t;break}}
   if(best>1)continue;const rest=1-best+.12;b.p.x+=m.x*rest+rnd(.012,-.012);b.p.z+=m.z*rest+rnd(.012,-.012);b.v.set(m.x/Math.max(dt,.008)*.35+rnd(.12,-.12),rnd(.5,.15),m.z/Math.max(dt,.008)*.35+rnd(.12,-.12));b.v.clampLength(0,1.6);b.rest=0;b.on=0;hit++}
  if(G.time()-sndAt>.2&&l/dt>.35){sndAt=G.time();G.sweep('bandpass',3200,1700,.6,.1+.05*Math.min(1,l/dt/2),.19);G.buzz(.18+.1*Math.min(1,hit/6),35)}}
 function snip(){G.sfx('ciach');G.buzz(.5,30);const a=shovel.localToWorld(V(0,0,-.3)),b=shovel.localToWorld(V(0,0,-.64)),m=new T.Matrix4(),q=new T.Quaternion(),Y=V(0,1,0);let n=0;
  for(let i=0;i<sprig.length;i++){const s=sprig[i];if(s.e<.03||s.p.distanceToSquared(b)>.5)continue;let h=9;for(let t=0;t<=5;t++){const p=a.clone().lerp(b,t/5).sub(s.p),d=p.dot(s.n);if(d>-.16&&d<s.e+.05&&p.addScaledVector(s.n,-d).lengthSq()<(G.xr?.03:.048))h=Math.min(h,d)}if(h>8)continue;h=h<(G.xr?.1:.17)?.012:h;if(h>s.e-.008)continue;
   if(s.e>.045&&h<=.045)spLeft--;const c=s.p.clone().addScaledVector(s.n,(h+s.e)/2);s.e=h;setSprig(i,m,q,Y);n++;if(Math.random()<.85)addBit(c,s.n.clone().multiplyScalar(rnd(.7,.2)).add(V(rnd(.3,-.3),rnd(.5),rnd(.3,-.3))),'pęd')}
  if(n)sprigs.instanceMatrix.needsUpdate=true}
 function setSprig(i,m,q,Y){const s=sprig[i];q.setFromUnitVectors(Y,s.n);sprigs.setMatrixAt(i,m.compose(s.p,q,V(s.e<.03?.001:1,Math.max(.001,s.e+.05),s.e<.03?.001:1)))}
 function blades(o){if(!cur?.userData.a)return;cur.userData.a.rotation.y=-o*.42;cur.userData.b.rotation.y=o*.42}
 function shears(dt,want){const was=open;open+=(want-open)*Math.min(1,dt*26);blades(open);if(was>.35&&open<=.35)snip()}

 /* ---------- POZY BEZ GOGLI ---------- */
 function place(hx,hy,hz,p,ya,roll=0){shovel.position.set(hx,hy,hz);const e=new T.Euler(-p,ya,roll,'YXZ');shovel.quaternion.setFromEuler(e);shovel.updateMatrixWorld(true)}
 function pose(dt,yaw,pitch,act){const P=G.rig.position,s=Math.sin(yaw),c=Math.cos(yaw),at=(f,r)=>[P.x-s*f+c*r,P.z-c*f-s*r],edge=act&&!prevAct;prevAct=act;if(!tool){if(edge)G.take();return}const L=LEN[tool];
  if(tool==='kosa'){swing+=dt*(act?5.2:0);const w=act?Math.sin(swing)*.62:.12,p=.62,[x,z]=at(.05,.2);place(x,L*Math.sin(p)+(act?.055:.2),z,p,yaw-w*.8+.1);mow(dt,act)}
  else if(tool==='miotla'){pt=act?(pt+dt*1.35)%1:.3;const u=act?(pt<.62?pt/.62:1-(pt-.62)/.38):.3,up=act?(pt<.62?0:Math.sin((pt-.62)/.38*Math.PI)*.12):.12,p=.86,[x,z]=at(-.1+u*.62,.14);place(x,L*Math.sin(p)+.012+up,z,p,yaw+.06);broom(dt)}
  else if(tool==='nozyce'){const cp=G.cam.position.y+P.y,f=.42+clamp(-pitch-.3,0,.95)*.78,[x,z]=at(Math.cos(pitch)*f,.1);place(x,cp-.14+Math.sin(pitch)*f,z,-pitch+.06,yaw+.05);snipT+=dt;shears(dt,act?(snipT%.3<.15?1:0):.25)}
  else spade(dt,yaw,pitch,edge)}
 /* szpadel: cel wyznacza spojrzenie; jedno naciśnięcie kopie, następne wysypuje */
 let aim0=1;function spade(dt,yaw,pitch,edge){const P=G.rig.position,s=Math.sin(yaw),c=Math.cos(yaw),L=LEN.szpadel,D=BL.szpadel.d,ti=TILT.szpadel;
  if(edge&&!phase){phase=G.load()>.0015?'dump':'dig';pt=0;aim0=clamp(1.5/Math.tan(Math.max(.55,-pitch)),.8,1.6)}
  const from=(d,y,p)=>{const b=p-ti,f=d-Math.cos(p)*L-Math.cos(b)*D;return[f,y+Math.sin(p)*L+Math.sin(b)*D,p]},carry=[.12,.95,.3];let k=carry,roll=0;const seg=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t*t*(3-2*t)));
  if(phase){pt+=dt/(phase==='dig'?1.05:.65);const u=pt;const g=hAt(P.x-s*aim0,P.z-c*aim0);
   if(phase==='dig'){const A=from(aim0,g+.14,1.28),b=1.28-ti,B=from(aim0+Math.cos(b)*.36,g+.14-Math.sin(b)*.36,1.28),C=from(aim0+.02,g+.02,.5);k=u<.16?seg(carry,A,u/.16):u<.42?seg(A,B,(u-.16)/.26):u<.74?seg(B,C,(u-.42)/.32):seg(C,carry,Math.min(1,(u-.74)/.26))}
   else{const A=from(aim0+.1,g+.32,.35);k=u<.4?seg(carry,A,u/.4):u<.75?A:seg(A,carry,(u-.75)/.25);roll=u<.4?0:u<.75?Math.min(1,(u-.4)/.2)*2.3:2.3*(1-(u-.75)/.25);if(u>.55&&G.load()>.0005)G.release(V(-s*.25,-.2,-c*.25))}
   if(pt>=1)phase=''}
  place(P.x-s*k[0]+c*.12*(phase?.4:1),k[1],P.z-c*k[0]-s*.12*(phase?.4:1),k[2],yaw,roll)}

 /* ---------- PRACA W GOGLACH ---------- */
/* Branie narzędzi w goglach: sięgnij i ściśnij albo wyceluj dłonią i naciśnij spust. B lub Y (albo wciśnięty drążek) ustawia
    wszystkie narzędzia w półkolu przed graczem. */
 function setBelt(on){belt=on;if(on){const H=V().setFromMatrixPosition(G.cam.matrixWorld),d=V(0,0,-1).transformDirection(G.cam.matrixWorld).setY(0).normalize(),a0=Math.atan2(-d.x,-d.z);racks.forEach((r,i)=>{const a=a0-(i-1.5)*.46;r.x=H.x-Math.sin(a)*.85;r.z=H.z-Math.cos(a)*.85;r.y=Math.max(H.y-.28,LEN[r.k]+(r.k==='nozyce'?.7:.36));r.g.rotation.set(-Math.PI/2,a,0,'YXZ');r.g.position.set(r.x,r.y,r.z);r.s.position.set(r.x,r.y+(r.k==='kosa'?.32:.14),r.z)})}
  else for(const r of racks){[r.x,r.y,r.z]=r.home;r.g.rotation.set(-Math.PI/2,-Math.PI/2,0,'YXZ');r.g.position.set(r.x,r.y,r.z);r.s.position.set(r.x-.12,2.14,r.z)}hover=[];labels()}
 function pick(h,free){/* free: wolno celować z daleka */const p=V().setFromMatrixPosition(h.g.matrixWorld),o=V().setFromMatrixPosition(h.r.matrixWorld),d=V(0,0,-1).transformDirection(h.r.matrixWorld);let b=null,bs=9;
  for(const r of racks){if(r.k===tool)continue;const lo=r.y-LEN[r.k]-.15,hi=r.y+.12,yy=clamp(p.y,lo,hi),n=p.distanceTo(V(r.x,yy,r.z));let s=n<(free?.2:.32)?n:9;
   if(free&&s>8)for(let t=0;t<=6;t++){const q=V(r.x,mix(lo,hi,t/6),r.z).sub(o),al=q.dot(d);if(al<.1||al>7)continue;const e=q.addScaledVector(d,-al).length();if(e<.12+al*.07)s=Math.min(s,1+e/(.12+al*.07)+al*.05)}
   if(s<bs){bs=s;b=r}}return b}
 function grabTools(m,o,busy){if(fresh){/* przycisk trzymany jeszcze z menu nie bierze narzędzia */for(const h of[m,o])if(h)h.was=h.wasT=h.wasB=true;fresh=false}const now=[];let got=null;[m,o].forEach((h,i)=>{const bm=beams[i];bm.visible=false;if(!h||!h.src)return;const gp=h.src.gamepad,sq=!!(h.sq||gp?.buttons[1]?.pressed),tg=(gp?.buttons[0]?.value||0)>.5,bb=!!(gp?.buttons[5]?.pressed||gp?.buttons[3]?.pressed);
   if(bb&&!h.wasB){setBelt(!belt);G.sfx('klik');G.buzz(.4,40)}h.wasB=bb;const free=!tool||belt,r=busy&&h===o&&!belt?null:pick(h,free);
   if(r){now.push(r.k);if(free){const a=V().setFromMatrixPosition(h.r.matrixWorld),e=V(r.x,clamp(a.y,r.y-LEN[r.k],r.y),r.z),l=a.distanceTo(e);bm.position.copy(a);bm.quaternion.setFromUnitVectors(V(0,1,0),e.sub(a).normalize());bm.scale.set(1,l,1);bm.visible=l>.2}
    if((sq&&!h.was)||(free&&tg&&!h.wasT))got=r}h.was=sq;h.wasT=tg});
  if(now.join()!==hover.join()){if(now.some(k=>!hover.includes(k)))G.buzz(.25,25);hover=now;labels()}
  if(got){lock=true;for(const b of beams)b.visible=false;if(belt)setBelt(false);hover=[];equip(got.k)}}
 function vr(dt,m,o,tr,busy){grabTools(m,o,busy);if(tr<.1)lock=false;if(lock)tr=0;
  if(tool==='kosa')mow(dt,tr>.25);else if(tool==='miotla')broom(dt);else if(tool==='nozyce'){let w=1-tr;if(o&&o.sq&&m){const d=V().setFromMatrixPosition(o.g.matrixWorld).distanceTo(V().setFromMatrixPosition(m.g.matrixWorld));if(d<.55)w=Math.min(w,clamp((d-.13)/.2,0,1))}shears(dt,w)}}
 /* najbliższe narzędzie w zasięgu, bez gogli */
 function near(){const p=G.rig.position;let b=null,d=1.75;for(const r of racks){if(r.k===tool)continue;const q=Math.hypot(r.x-p.x,r.z-p.z);const f=((r.x-p.x)*-Math.sin(G.yaw())+(r.z-p.z)*-Math.cos(G.yaw()))/Math.max(q,.01);const s=q-(f*.5);if(q<1.9&&s<d){d=s;b=r}}return b}

 /* ---------- SILNIK ---------- */
 function engine(){const ac=G.ac();if(!ac)return;const on=G.playing()&&tool==='kosa'&&G.time()-gasT<.12;/* bez gazu cisza */if(on&&!hum){const a=ac.createOscillator(),b=ac.createOscillator(),f=ac.createBiquadFilter(),g=ac.createGain(),l=ac.createOscillator(),lg=ac.createGain();a.type='sawtooth';b.type='square';l.type='sawtooth';f.type='lowpass';f.Q.value=2;g.gain.value=0;lg.gain.value=.03;l.connect(lg).connect(g.gain);a.connect(f);b.connect(f);f.connect(g).connect(ac.destination);a.start();b.start();l.start();hum={a,b,l,f,g}}if(!hum)return;const t=ac.currentTime,k=60+rev*105;hum.a.frequency.setTargetAtTime(k,t,.04);hum.b.frequency.setTargetAtTime(k*.502,t,.04);hum.l.frequency.setTargetAtTime(k*.5,t,.04);hum.f.frequency.setTargetAtTime(380+rev*1500,t,.05);hum.g.gain.setTargetAtTime(on?.03+rev*.065:0,t,on?.05:.12)}

 /* ---------- POZIOM ---------- */
 const spot=(r,taken)=>{/* wolne miejsce na trawniku */let best=null,bs=-1;const c=G.START();for(let z=-3;z<LAWNZ[cfg.yard]-r;z+=.2)for(let x=-6.8;x<6.8;x+=.2){let ok=1;for(let a=0;a<12&&ok;a++){const k=idx(x+Math.cos(a*.524)*(r+.12),z+Math.sin(a*.524)*(r+.12));if(k<0||!lawn[k])ok=0}if(!ok||!lawn[idx(x,z)])continue;let d=9;for(const t of taken)d=Math.min(d,Math.hypot(x-t.x,z-t.z)-t.r-r);if(d<.35)continue;const s=-Math.abs(d-.7)*1.2-Math.hypot(x-c[0],z-3)*.25+h2(x*10|0,z*10|0)*.3;if(s>bs||!best){bs=s;best={x,z,r}}}return best};
 function reset(){tasks=TASKS[cfg.level];const W=GROW[cfg.grow],o=rnd(40),mowing=tasks.includes('kosa');U.uBase.value=BASE;left=0;
  for(let k=0;k<N*N;k++){const i=k%N,j=k/N|0,f=fbm(i*.012+o,j*.012+o,8,3);Hs[k]=BASE;let g=0;if(lawn[k]&&mowing){g=W.g*(.72+.6*f);left++}grass[k]=g;gD[k*4]=clamp(g*510,0,255);gD[k*4+1]=mowing&&lawn[k]?255:0;gD[k*4+2]=0}
  total=Math.max(1,left);G.clearGround();gFull=true;gDirty=true;
  const m=new T.Matrix4(),q=new T.Quaternion(),Y=V(0,1,0);spLeft=0;sprig.forEach((s,i)=>{s.e=tasks.includes('nozyce')?W.h*rnd(1.2,.55):.012;if(s.e>.045)spLeft++;setSprig(i,m,q,Y)});sprigs.instanceMatrix.needsUpdate=true;S.sp=Math.max(1,spLeft);
  for(const b of bit){b.live=0;b.on=0;b.rest=1}bitsDirty=true;maxOn=1;onPav=0;if(tasks.includes('miotla')){const Z=G.ZONES[cfg.yard],n=W.l;let c=0,t=0;const cl=[];while(c<n&&t++<20000){if(!cl.length||Math.random()<.03){cl.push([rnd(7.4,-7.4),rnd(8.2,-4)]);if(cl.length>14)cl.shift()}const a=cl[Math.floor(Math.random()*cl.length)],x=a[0]+rnd(1,-1)*rnd(1.1),z=a[1]+rnd(1,-1)*rnd(1.1);if(!pave(x,z)||G.cols.some(b=>x>b[0]&&x<b[2]&&z>b[1]&&z<b[3]))continue;addBit(V(x,.008,z),V(),'liść');const b=bit[bi];b.rest=1;b.t=rnd(.25,-.25);b.on=1;c++}onPav=c;maxOn=Math.max(1,c)}
  holes=[];heap=null;if(tasks.includes('szpadel')){const t=[];const h=spot(.55,t);if(h){t.push(h);heap=h;for(let i=0;i<5;i++){const q=spot(.24,t);if(q){t.push(q);holes.push(q)}}}
   const ring=(c,R)=>{for(let z=c.z-R-.3;z<c.z+R+.3;z+=CELL)for(let x=c.x-R-.3;x<c.x+R+.3;x+=CELL){const k=idx(x,z);if(k<0)continue;const a=X0+(k%N+.5)*CELL,b=Z0+((k/N|0)+.5)*CELL,v=clamp((R-Math.hypot(a-c.x,b-c.z))/.1+.5,0,1);gD[k*4+2]=Math.max(gD[k*4+2],v*255);if(grass[k]>.03&&Math.hypot(a-c.x,b-c.z)<R+.1){if(grass[k]>DONE)left--;grass[k]=.03;gD[k*4]=15}}};for(const c of holes)ring(c,.3);if(heap)ring(heap,.55);total=Math.max(1,left)}
  prog={};measure();labels()}
 function measure(){const p={};if(tasks.includes('kosa'))p.kosa=(1-left/total)/.95;if(tasks.includes('nozyce'))p.nozyce=(1-spLeft/S.sp)/.93;if(tasks.includes('miotla'))p.miotla=(1-onPav/maxOn)/.95;
  if(tasks.includes('szpadel')){let a=0;for(const h of holes){let d=0,n=0;for(let z=-.16;z<=.161;z+=.05)for(let x=-.16;x<=.161;x+=.05){if(x*x+z*z>.0256)continue;d+=clamp(-hAt(h.x+x,h.z+z),0,.3);n++}h.p=clamp(d/n/.185,0,1);a+=h.p/holes.length}let v=0;if(heap)for(let z=-.8;z<=.8;z+=CELL)for(let x=-.8;x<=.8;x+=CELL)v+=Math.max(0,hAt(heap.x+x,heap.z+z))*CELL*CELL;p.szpadel=(a*.75+clamp(v/(.013*holes.length),0,1)*.25)/.95}
  let done=0;for(const k of tasks){const v=clamp(p[k]||0,0,1);if(v>=1&&(prog[k]||0)<1&&G.playing()&&tasks.length>1){G.bell();const tp=TASKNAME[k]+': gotowe!';G.say(tp);setTimeout(()=>{if(G.msg()===tp)G.say('')},4000)}prog[k]=v;done+=v/tasks.length}if(tool||!G.playing())labelsIf();U.uHint.value=prog.kosa>.7&&prog.kosa<1?1:0;return done}
 let ls='';function labelsIf(){const s=tasks.map(k=>prog[k]>=1?1:0).join('')+tool;if(s!==ls){ls=s;labels()}}
 function step(dt){stepBits(dt);engine();if(gDirty){gT.clearUpdateRanges();let n=0;for(let j=0;j<N;j++)n+=rows[j];if(!gFull&&n<90)for(let j=0;j<N;j++)if(rows[j])gT.addUpdateRange(j*N*4,N*4);gT.needsUpdate=true;gDirty=false}
  if(G.playing()&&!G.xr){const r=near();G.takeLabel(r?NAZWA[r.k]:'')}}
 return{build,reset,measure,step,pose,vr,equip,hard,near,
  take(){const r=near();if(r)equip(r.k)},stop(){if(belt)setBelt(false);for(const b of beams)b.visible=false;rev=0;if(spin)spin.material.opacity=0},
  get tool(){return tool},get belt(){return belt},get hover(){return hover},get loud(){return G.time()-gasT<.12},get grip(){return GRIP[tool]||'D'},get holes(){return holes},get heap(){return heap},get racks(){return racks},get prog(){return prog},get bits(){return bit},get sprig(){return sprig},get grass(){return grass},get lawn(){return lawn},
  text(){return tasks.map(k=>TASKNAME[k]+' '+Math.floor((prog[k]||0)*100)+'%').join('  ')},
  limit(){let t=45;for(const k of tasks)t+=k==='kosa'?total*CELL*CELL*2.6:k==='nozyce'?S.sp*.2:k==='miotla'?maxOn*.42:150;return t}}}
