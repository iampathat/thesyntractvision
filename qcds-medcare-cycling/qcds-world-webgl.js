/* © 2026 Patrik Sundblom. All Rights Reserved.
 * Opt-in QCDS world mesh renderer. No changes to the existing FTMS/game engine.
 */
import {buildWorldMesh,worldRiderPose} from './world-mesh.js';
import {buildRiderMesh} from './rider-mesh.js';
import {cameraPair} from './camera-rig.mjs';
import {worldSurface} from './world-surface.mjs';
const VERT=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
uniform mat4 uViewProjection;
out vec3 vNormal;out vec3 vPosition;out float vDepth;
void main(){vNormal=normal;vPosition=position;vec4 p=uViewProjection*vec4(position,1.);vDepth=p.w;gl_Position=p;}`;
const FRAG=`#version 300 es
precision highp float;
in vec3 vNormal;in vec3 vPosition;in float vDepth;
uniform vec3 uSun;uniform vec3 uFog;uniform vec3 uAlbedo;
uniform float uOpacity;uniform float uHaze;uniform float uRoughness;uniform float uSnow;uniform float uRoad;uniform float uWetness;uniform float uShadowStrength;uniform float uForest;uniform float uGround;uniform float uForestVariation;uniform vec3 uCamera;
out vec4 color;
void main(){
 vec3 n=normalize(vNormal);
 float direct=max(0.,dot(n,normalize(uSun)));
 float ambient=.47+.25*clamp(n.y,0.,1.);
 // The same joint world oracle controls sunlight contrast and surface wetness.
 direct*=mix(.68,1.0,clamp(uShadowStrength,0.,1.));
 float detail=.94+.06*sin(vPosition.x*1.7)*sin(vPosition.z*1.3);
 vec3 surface=uAlbedo*(ambient+.6*direct)*detail;
 // Stable world-space crown shading, driven by the same joint forest oracle.
 if(uForest>.5){
  float broad=sin(vPosition.x*.31+vPosition.z*.19)*sin(vPosition.y*.43-vPosition.z*.27);
  float fine=sin(vPosition.x*2.7+vPosition.y*1.9)*sin(vPosition.z*2.1-vPosition.y*1.3);
  float leaf=clamp(.82+.13*broad+.10*fine, .58,1.06);
  surface*=mix(1.,leaf,clamp(uForestVariation,0.,1.));
  // Joint QCDS sun/forest decision: canopy self-shading uses actual 3D normals,
  // not a camera-facing sprite or independently chosen material layer.
  float sunFacing=max(dot(n,normalize(uSun)),0.);
  float canopyOcclusion=mix(.72,1.,sunFacing);
  surface*=mix(1.,canopyOcclusion,clamp(uForestVariation,0.,1.));
  surface*=.84+.16*clamp(n.y,0.,1.);
 }
 // Terrain and forest floor are evaluated in the same world-space coordinates.
 // This creates continuous ground cover across camera poses without billboards.
 if(uGround>.5){
  float cover=clamp(uForestVariation,0.,1.);
  float groundPatch=sin(vPosition.x*.37+sin(vPosition.z*.13))*cos(vPosition.z*.41-vPosition.x*.11);
  float blades=sin(vPosition.x*5.7+vPosition.z*1.9)*cos(vPosition.z*6.3-vPosition.x*2.1);
  float slope=clamp(n.y,0.,1.);
  float moss=clamp(.5+.34*groundPatch+.16*blades,0.,1.)*slope*cover;
  vec3 woodland=vec3(.19,.32,.13)*(ambient+.48*direct);
  surface=mix(surface,woodland,moss*.48);
  surface*=.92+.08*groundPatch;
 }
 if(uRoad>.5){
  float wet=clamp(uWetness,0.,1.);
  vec3 viewDir=normalize(uCamera-vPosition);
  vec3 reflected=reflect(-normalize(uSun),n);
  float spec=pow(max(dot(viewDir,reflected),0.),mix(32.,90.,wet));
  // Camera-independent multi-scale road aggregate, evaluated in world coordinates.
  // Roughness and wetness are selected by the SAME joint QCDS world oracle.
  float coarse=sin(vPosition.x*8.1+sin(vPosition.z*3.7))*sin(vPosition.z*9.3);
  float fine=sin(vPosition.x*37.7+vPosition.z*13.1)*sin(vPosition.z*41.9-vPosition.x*11.7);
  float aggregate=mix(.965,1.035,.5+.5*coarse)*mix(.97,1.03,.5+.5*fine);
  float rough=clamp(uRoughness,0.,1.);
  surface*=mix(1.,aggregate,.35+.65*rough);
  // Wet asphalt already has a darker oracle albedo; avoid double darkening.
  // Grazing-angle sky reflection makes wet roads readable beyond the sun highlight.
  float fresnel=pow(1.-clamp(dot(n,viewDir),0.,1.),5.);
  float film=wet*mix(.85,.35,rough);
  surface=mix(surface,uFog,film*(.035+.30*fresnel));
  surface+=vec3(.26,.29,.32)*spec*film*max(dot(n,normalize(uSun)),0.);
 }
 // Winter cover is a property of the same selected world state, not a camera overlay.
 // Up-facing ground and canopy surfaces accumulate more snow; road is cleared.
 float snowFacing=smoothstep(.22,.8,n.y);
 float snowAmount=clamp(uSnow,0.,1.)*snowFacing*(uRoad>.5?.12:1.);
 float snowVariation=.88+.12*sin(vPosition.x*.19+vPosition.z*.23);
 surface=mix(surface,vec3(.86,.91,.96)*(ambient+.42*direct)*snowVariation,snowAmount);
 float fog=1.-exp(-pow(max(length(uCamera-vPosition)-15.,0.)/mix(360.,125.,uHaze),1.45));
 color=vec4(mix(surface,uFog,clamp(fog,0.,.86)),uOpacity);
}`;
function shader(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
function program(gl){const p=gl.createProgram(),v=shader(gl,gl.VERTEX_SHADER,VERT),f=shader(gl,gl.FRAGMENT_SHADER,FRAG);gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;}
function perspective(fov,aspect,near,far){const f=1/Math.tan(fov/2),o=new Float32Array(16);o[0]=f/aspect;o[5]=f;o[10]=(far+near)/(near-far);o[11]=-1;o[14]=2*far*near/(near-far);return o;}
function lookAt(eye,target){let z=eye.map((v,i)=>v-target[i]);let n=Math.hypot(...z);z=z.map(v=>v/n);let x=[z[2],0,-z[0]];n=Math.hypot(...x);x=x.map(v=>v/n);const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-x.reduce((s,v,i)=>s+v*eye[i],0),-y.reduce((s,v,i)=>s+v*eye[i],0),-z.reduce((s,v,i)=>s+v*eye[i],0),1]);}
function multiply(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o;}
function mesh(gl,positions,normals,indices){const vao=gl.createVertexArray();gl.bindVertexArray(vao);const buffers=[];for(const [data,loc] of [[positions,0],[normals,1]]){const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0);}const ib=gl.createBuffer();buffers.push(ib);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);gl.bindVertexArray(null);return {vao,buffers,count:indices.length};}
// Soft contact shadow projected onto the actual road surface.
function contactShadow(field,pose){
 const positions=[],normals=[],indices=[];
 const c=Math.cos(pose.heading),s=Math.sin(pose.heading);
 for(let ring=0;ring<4;ring++){
  const radius=[.22,.55,.85,1][ring];
  for(let i=0;i<32;i++){
   const a=i*Math.PI/16,dx=Math.cos(a)*.42*radius,dz=Math.sin(a)*1.13*radius;
   const x=pose.x+c*dx+s*dz,z=pose.z-s*dx+c*dz;
   positions.push(x,field.road(z).y+.075,z);normals.push(0,1,0);
   if(ring<3){const j=ring*32+i,k=ring*32+(i+1)%32;indices.push(j,k,j+32,k,k+32,j+32);}
  }
 }
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint32Array(indices)};
}
function roadNormals(positions){const normals=new Float32Array(positions.length);for(let i=0;i<normals.length;i+=3)normals[i+1]=1;return normals;}
function ridgeMesh(field,seed){
 // A distant mountain is a connected 2D heightfield, not a vertical billboard.
 // Ridge heights rise from the same deterministic world field as the foreground.
 const positions=[],normals=[],indices=[],cols=100,rows=16;
 for(let z=0;z<=rows;z++)for(let x=0;x<=cols;x++){
  const px=-320+x*640/cols,pz=270+z*320/rows;
  const envelope=Math.pow(Math.sin(Math.PI*x/cols),1.6);
  const ridge=22+48*envelope*(.65+.35*Math.sin(x*.14+seed*.1));
  const depthFade=Math.sin(Math.PI*z/rows);
  const py=field.height(px,pz)+ridge*depthFade;
  positions.push(px,py,pz);
 }
 for(let z=0;z<=rows;z++)for(let x=0;x<=cols;x++){
  const i=(z*(cols+1)+x)*3;
  const l=(z*(cols+1)+Math.max(0,x-1))*3,r=(z*(cols+1)+Math.min(cols,x+1))*3;
  const b=(Math.max(0,z-1)*(cols+1)+x)*3,t=(Math.min(rows,z+1)*(cols+1)+x)*3;
  const dx=(positions[r+1]-positions[l+1])/Math.max(.01,positions[r]-positions[l]);
  const dz=(positions[t+1]-positions[b+1])/Math.max(.01,positions[t+2]-positions[b+2]);
  const m=Math.hypot(dx,1,dz);normals.push(-dx/m,1/m,-dz/m);
 }
 for(let z=0;z<rows;z++)for(let x=0;x<cols;x++){
  const i=z*(cols+1)+x,j=i+cols+1;indices.push(i,j,i+1,i+1,j,j+1);
 }
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint32Array(indices)};
}

// True 3D forest-floor tufts. Each accepted trunk anchors a cluster in the
// same terrain/water/road-constrained world, independent of camera orientation.
function understoryMesh(field,forest,water){
 const positions=[],normals=[],indices=[];
 const density=Math.max(0,Math.min(1,Number(field.oracle.forestDensity)||0));
 if(density===0||!forest.instances?.length)return {positions:new Float32Array(0),normals:new Float32Array(0),indices:new Uint32Array(0)};
 const addTriangle=(a,b,c)=>{
  const base=positions.length/3;
  positions.push(...a,...b,...c);
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,mag=Math.hypot(nx,ny,nz)||1;
  for(let k=0;k<3;k++)normals.push(nx/mag,ny/mag,nz/mag);
  indices.push(base,base+1,base+2);
 };
 const safe=(x,z,r)=>{
  const shoulder=field.width*.5+field.oracle.shoulderWidth+r+.25;
  if(Math.abs(x-field.center(z))<=shoulder)return false;
  if(water?.count){
   const p=water.positions;
   for(let j=0;j<p.length;j+=12){
    const x0=Math.min(p[j],p[j+3]),x1=Math.max(p[j],p[j+3]);
    const z0=Math.min(p[j+2],p[j+8]),z1=Math.max(p[j+2],p[j+8]);
    if(x+r>x0&&x-r<x1&&z+r>z0&&z-r<z1)return false;
   }
  }
  return true;
 };
 // All plants originate from the exact QCDS-accepted forest footprints, never
 // from incidental trunk triangle order or camera-relative billboard coordinates.
 for(const tree of forest.instances){
  for(let n=0;n<9;n++){
   const angle=n*2.399963229728653+tree.x*.11;
   const radius=.7+n*.26;
   const x=tree.x+Math.cos(angle)*radius,z=tree.z+Math.sin(angle)*radius;
   if(!safe(x,z,.38))continue;
   const y=field.height(x,z)+.035;
   const h=(.48+.12*(n%5))*density;
   // Camera-independent four-blade grass geometry.
   for(let blade=0;blade<4;blade++){
    const a=angle+blade*Math.PI/4,dx=Math.cos(a),dz=Math.sin(a);
    addTriangle([x-dx*.24,y,z-dz*.24],[x+dx*.24,y,z+dz*.24],[x+dx*.04,y+h,z+dz*.04]);
    addTriangle([x+dx*.24,y,z+dz*.24],[x-dx*.24,y,z-dz*.24],[x+dx*.04,y+h,z+dz*.04]);
   }
  }
  // True volumetric understory shrubs with 3D canopy and terrain contact.
  // Shared water/road exclusion is checked on the shrub's entire footprint.
  for(let n=0;n<3;n++){
   const a=n*2.094395102+tree.z*.071;
   const distance=2.1+n*.85;
   const x=tree.x+Math.cos(a)*distance,z=tree.z+Math.sin(a)*distance;
   const radius=(.48+.13*(n%2))*density;
   if(!safe(x,z,radius))continue;
   const y=field.height(x,z),h=(1.35+.25*n)*density;
   const bottom=[x,y+.06,z],top=[x,y+h,z];
   const ring=[];
   for(let k=0;k<7;k++){const t=k*2*Math.PI/7;ring.push([x+Math.cos(t)*radius,y+h*.42,z+Math.sin(t)*radius]);}
   for(let k=0;k<7;k++){
    const next=(k+1)%7;
    addTriangle(bottom,ring[k],ring[next]);
    addTriangle(ring[k],top,ring[next]);
   }
  }
 }
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint32Array(indices)};
}


// Roadside structures are real camera-independent 3D meshes in the shared
// QCDS terrain frame. Winter snow, sunlight and fog use the same shader/oracle.
function roadsideSettlement(field,forest,water){
 const positions=[],normals=[],indices=[],roofPositions=[],roofNormals=[],roofIndices=[];
 const addFace=(a,b,c,d,n)=>{
  const start=positions.length/3;
  for(const p of [a,b,c,d]){positions.push(...p);normals.push(...n);}
  indices.push(start,start+1,start+2,start,start+2,start+3);
 };
 const cube=(x,y,z,w,h,d)=>{
  const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2,y1=y+h;
  addFace([x0,y,z1],[x1,y,z1],[x1,y1,z1],[x0,y1,z1],[0,0,1]);
  addFace([x1,y,z0],[x0,y,z0],[x0,y1,z0],[x1,y1,z0],[0,0,-1]);
  addFace([x0,y,z0],[x0,y,z1],[x0,y1,z1],[x0,y1,z0],[-1,0,0]);
  addFace([x1,y,z1],[x1,y,z0],[x1,y1,z0],[x1,y1,z1],[1,0,0]);
  addFace([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],[0,1,0]);
 };
 const clear=(x,z,r)=>{
  if(Math.abs(x-field.center(z))<field.width/2+field.oracle.shoulderWidth+r+1)return false;
  for(const tree of forest.instances||[])if(Math.hypot(tree.x-x,tree.z-z)<tree.crownRadius+r+1)return false;
  if(water?.count){const p=water.positions;for(let i=0;i<p.length;i+=12){
   const x0=Math.min(p[i],p[i+3]),x1=Math.max(p[i],p[i+3]);
   const z0=Math.min(p[i+2],p[i+8]),z1=Math.max(p[i+2],p[i+8]);
   if(x+r>x0&&x-r<x1&&z+r>z0&&z-r<z1)return false;
  }}
  return true;
 };
 let houses=0,posts=0;
 for(const z of [62,154,238]){
  const x=field.center(z)+field.width/2+field.oracle.shoulderWidth+16;
  if(!clear(x,z,7))continue;
  const y=field.height(x,z);
  cube(x,y,z,9,5.4,8);
  // Sloped roof, pitched in world-space (not a billboard).
  const x0=x-5.3,x1=x+5.3,z0=z-4.8,z1=z+4.8,peak=y+8.1,eave=y+5.4;
  const face=(a,b,c)=>{const base=roofPositions.length/3;
   const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
   const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,m=Math.hypot(nx,ny,nz)||1;
   for(const p of [a,b,c]){roofPositions.push(...p);roofNormals.push(nx/m,ny/m,nz/m);}
   roofIndices.push(base,base+1,base+2);
  };
  face([x0,eave,z0],[x1,eave,z0],[x,peak,z0]);
  face([x1,eave,z1],[x0,eave,z1],[x,peak,z1]);
  for(const [a,b,c,d] of [
   [[x0,eave,z0],[x,peak,z0],[x,peak,z1],[x0,eave,z1]],
   [[x,peak,z0],[x1,eave,z0],[x1,eave,z1],[x,peak,z1]]]){
   face(a,b,c);face(a,c,d);
  }
  houses++;
 }
 for(let z=18;z<280;z+=8)for(const side of [-1,1]){
  const x=field.center(z)+side*(field.width/2+field.oracle.shoulderWidth+2.5);
  if(!clear(x,z,.3))continue;
  cube(x,field.height(x,z),z,.22,1.35,.22);posts++;
 }
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),
  indices:new Uint32Array(indices),roof:{positions:new Float32Array(roofPositions),normals:new Float32Array(roofNormals),indices:new Uint32Array(roofIndices)},houses,posts};
}


// Road markings are tessellated in world space, following the road cross section.
function roadMarkings(field){
 const positions=[],normals=[],indices=[];
 function strip(z0,z1,offset,width){
  for(let z=z0;z<z1;z+=.5){
   const end=Math.min(z+.5,z1),base=positions.length/3;
   for(const t of [z,end]){
    const p=field.road(t);
    // Offset along the horizontal road normal, rather than global X.
    const tx=p.tangent[0],tz=p.tangent[2],m=Math.hypot(tx,tz)||1;
    for(const side of [-1,1]){
     const d=offset+side*width/2;
     positions.push(p.x+d*tz/m,p.y+.065,t-d*tx/m);
    }
   }
   for(let i=0;i<4;i++)normals.push(0,1,0);
   indices.push(base,base+2,base+1,base+1,base+2,base+3);
  }
 }
 for(let z=0;z<300;z+=6)strip(z,z+3,0,.13);
 for(const side of [-1,1])strip(0,300,side*(field.width/2-.23),.11);
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint32Array(indices)};
}

export class QcdsWorldWebGL{
 constructor(canvas){this.canvas=canvas;this.gl=canvas.getContext('webgl2',{antialias:true,alpha:false});if(!this.gl)throw Error('WebGL2 unavailable');this.program=program(this.gl);this.meshes=[];this.active=false;this.frame=0;this.cameraMode='fixed';this.cameraSeed='camera-001';this.worldSeed='qcds-baseline';}
 rebuild(options){const gl=this.gl;for(const m of this.meshes)for(const b of m.mesh.buffers)gl.deleteBuffer(b);for(const m of this.meshes)gl.deleteVertexArray(m.mesh.vao);this.meshes=[];const world=buildWorldMesh({...options,step:5,halfWidth:110,length:300});this.field=world.field;this.worldDecision=world.field.oracle;const add=(data,color,road=0,forest=0,ground=0)=>this.meshes.push({mesh:mesh(gl,data.positions,data.normals||roadNormals(data.positions),data.indices),color,road,forest,ground});const surface=worldSurface(world.field.oracle);this.surface=surface;add(world.terrain,surface.terrain,0,0,1);add(ridgeMesh(world.field,world.field.seed),surface.terrain.map((v,i)=>v*(i===2?1.08:.86)));add(world.road,surface.road,1);add(roadMarkings(world.field),[.86,.85,.77]);add(world.forest.trunks,surface.trunks);add(world.forest.crowns,surface.crowns,0,1);const undergrowth=understoryMesh(world.field,world.forest,world.water);if(undergrowth.indices.length)add(undergrowth,[.19,.37,.13],0,0,1);if(world.water.count)add(world.water,surface.water);const settlement=roadsideSettlement(world.field,world.forest,world.water);if(settlement.indices.length)add(settlement,[.57,.45,.33]);if(settlement.roof.indices.length)add(settlement.roof,[.29,.12,.085]);this.settlementEvidence={houses:settlement.houses,posts:settlement.posts};this.options=options;this.worldSeed=String(options.worldSeed||'qcds-baseline');this.render();}
 setRide(snapshot){if(!snapshot?.player)return;const km=Number(snapshot.player.km)||0;this.ride={z:18+((Math.max(0,km-.07)*1000)%240),riders:[{gap:0,lane:0,cadence:snapshot.cadence,speedKmh:snapshot.speedKmh},...(snapshot.others||[]).filter(b=>Math.abs((b.km-km)*1000)<65).slice(0,2).map(b=>({gap:(b.km-km)*1000,lane:Number(b.lane)||0,cadence:b.cadence,speedKmh:b.speedKmh}))]};}
 setCamera(mode='fixed',cameraSeed='camera-001'){if(mode!=='fixed'&&mode!=='random')throw Error('Unknown QCDS camera mode');this.cameraMode=mode;this.cameraSeed=String(cameraSeed);this.render();}
 cameraEvidence(){const pair=cameraPair({worldSeed:this.worldSeed,cameraSeed:this.cameraSeed,field:this.field});const p=this.field.road(0),t=this.field.road(90);return {...pair,fixed:{position:[p.x,p.y+3.4,-14],target:[t.x,t.y+1,t.z],fov:65},mode:this.cameraMode};}
 render(){const gl=this.gl,canvas=this.canvas;const dpr=Math.max(1,Number(globalThis.devicePixelRatio)||1),pixelBudget=2200000;
 const scale=Math.min(dpr,Math.sqrt(pixelBudget/Math.max(1,canvas.clientWidth*canvas.clientHeight)));
 const w=Math.max(2,Math.round(canvas.clientWidth*scale)),h=Math.max(2,Math.round(canvas.clientHeight*scale));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}gl.viewport(0,0,w,h);gl.enable(gl.DEPTH_TEST);const sky=this.surface.late?[.79,.65,.54]:[.65,.74,.82];gl.clearColor(...sky,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);const pair=this.cameraEvidence();let camera=pair[this.cameraMode];if(this.ride){const z=this.ride.z,p=this.field.road(z-7),t=this.field.road(z+18);camera={position:[p.x,p.y+2.15,p.z],target:[t.x,t.y+.75,t.z],fov:54};}const vp=multiply(perspective(camera.fov*Math.PI/180,w/h,.1,900),lookAt(camera.position,camera.target));const loc=n=>{this.uniforms??=new Map();if(!this.uniforms.has(n))this.uniforms.set(n,gl.getUniformLocation(this.program,n));return this.uniforms.get(n);};gl.uniformMatrix4fv(loc('uViewProjection'),false,vp);const decision=this.worldDecision;const late=this.surface.late;gl.uniform3fv(loc('uSun'),new Float32Array(this.surface.sun));gl.uniform3fv(loc('uFog'),new Float32Array(late?[.79,.65,.54]:[.65,.74,.82]));gl.uniform1f(loc('uHaze'),decision.fogDensity);gl.uniform1f(loc('uWetness'),this.surface.wetness);gl.uniform1f(loc('uSnow'),decision.snowCover||0);gl.uniform1f(loc('uRoughness'),this.surface.roughness);gl.uniform1f(loc('uShadowStrength'),this.surface.shadow);gl.uniform1f(loc('uForestVariation'),Math.max(0,Math.min(1,Number(decision.forestDensity)||0)));gl.uniform3fv(loc('uCamera'),new Float32Array(camera.position));gl.uniform1f(loc('uOpacity'),1);for(const item of this.meshes){gl.uniform3fv(loc('uAlbedo'),new Float32Array(item.color));gl.uniform1f(loc('uRoad'),item.road);gl.uniform1f(loc('uForest'),item.forest);gl.uniform1f(loc('uGround'),item.ground);gl.bindVertexArray(item.mesh.vao);gl.drawElements(gl.TRIANGLES,item.mesh.count,gl.UNSIGNED_INT,0);}
 // Riders and road share the same terrain field, sun, fog and depth buffer.
 // Update only the small articulated meshes; the terrain stays GPU resident.
 const time=performance.now()/1000;
 const cadence=Number.isFinite(Number(this.options.cadence))&&this.options.cadence!=null?Math.max(0,Number(this.options.cadence)):80;
 const speed=Number.isFinite(Number(this.options.speedKmh))&&this.options.speedKmh!=null?Math.max(0,Number(this.options.speedKmh)):28;
 for(let rider=0;rider<3;rider++){
  const entry=this.ride?.riders?.[rider];
  if(this.ride&&!entry)continue;
  const z=entry?this.ride.z+entry.gap:18+rider*7;
  if(z<0||z>290)continue;
  const pose=worldRiderPose(this.field,z,{lane:entry?.lane??(rider-1)*.72,cadence:entry?.cadence??cadence,speedKmh:entry?.speedKmh??speed});
  const shadow=contactShadow(this.field,pose),sm=mesh(gl,shadow.positions,shadow.normals,shadow.indices);
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
  gl.uniform3fv(loc('uAlbedo'),new Float32Array([.025,.028,.03]));
  gl.uniform1f(loc('uRoad'),0);gl.uniform1f(loc('uForest'),0);gl.uniform1f(loc('uGround'),0);
  gl.bindVertexArray(sm.vao);
  for(let ring=0;ring<3;ring++){gl.uniform1f(loc('uOpacity'),[.48,.29,.12][ring]);gl.drawElements(gl.TRIANGLES,192,gl.UNSIGNED_INT,ring*192*4);}
  gl.depthMask(true);gl.disable(gl.BLEND);gl.uniform1f(loc('uOpacity'),1);
  for(const b of sm.buffers)gl.deleteBuffer(b);gl.deleteVertexArray(sm.vao);
  // Integrate wheel travel and crank rotation independently; coasting does not pedal.
  this.riderMotion??=[];
  const motion=this.riderMotion[rider]??{time,z,wheel:0,crank:rider*1.1};
  const dt=Math.max(0,Math.min(.25,time-motion.time));
  const travel=z-motion.z;
  motion.wheel=(motion.wheel+(entry&&Math.abs(travel)<10?travel:entry?0:pose.speedKmh/3.6*dt)/.375)%(2*Math.PI);
  motion.crank=(motion.crank+pose.cadence/60*2*Math.PI*dt)%(2*Math.PI);
  motion.time=time;motion.z=z;this.riderMotion[rider]=motion;
  const body=buildRiderMesh({cadence:0,time:0,offset:motion.crank,roadHeight:0,lean:pose.lean,wheelPhase:motion.wheel});
  const c=Math.cos(pose.heading),s=Math.sin(pose.heading);
  const tangent=this.field.road(z).tangent,pitch=Math.atan2(tangent[1],Math.hypot(tangent[0],tangent[2])),cp=Math.cos(pitch),sp=Math.sin(pitch);
  for(let i=0;i<body.positions.length;i+=3){const x=body.positions[i],y=body.positions[i+1],zz=cp*body.positions[i+2]-sp*y;body.positions[i]=pose.x+c*x+s*zz;body.positions[i+1]=pose.y+cp*y+sp*body.positions[i+2];body.positions[i+2]=pose.z-s*x+c*zz;}
  for(let i=0;i<body.normals.length;i+=3){const x=body.normals[i],y=body.normals[i+1],zz=cp*body.normals[i+2]-sp*y;body.normals[i+1]=cp*y+sp*body.normals[i+2];body.normals[i]=c*x+s*zz;body.normals[i+2]=-s*x+c*zz;}
  const riderMesh=mesh(gl,body.positions,body.normals,body.indices);
  gl.uniform3fv(loc('uAlbedo'),new Float32Array(rider===0?[.12,.34,.66]:rider===1?[.77,.22,.13]:[.16,.22,.27]));
  gl.uniform1f(loc('uRoad'),0);gl.uniform1f(loc('uForest'),0);gl.uniform1f(loc('uGround'),0);
  gl.bindVertexArray(riderMesh.vao);
  const jersey=rider===0?[.12,.34,.66]:rider===1?[.77,.22,.13]:[.16,.22,.27];
  const materials={jersey,shorts:[.045,.055,.07],skin:[.69,.45,.32],rubber:[.035,.04,.045],metal:[.56,.59,.62],frame:[.12,.14,.17],helmet:[.82,.85,.88]};
  if(body.groups?.length){for(const group of body.groups){
   gl.uniform3fv(loc('uAlbedo'),new Float32Array(materials[group.name]||jersey));
   gl.drawElements(gl.TRIANGLES,group.count,gl.UNSIGNED_INT,group.start*4);
  }}else gl.drawElements(gl.TRIANGLES,riderMesh.count,gl.UNSIGNED_INT,0);
  for(const b of riderMesh.buffers)gl.deleteBuffer(b);
  gl.deleteVertexArray(riderMesh.vao);
 }
 gl.bindVertexArray(null);}
 dispose(){const gl=this.gl;for(const item of this.meshes){for(const b of item.mesh.buffers)gl.deleteBuffer(b);gl.deleteVertexArray(item.mesh.vao);}gl.deleteProgram(this.program);}
}
