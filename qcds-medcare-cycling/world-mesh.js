/* © 2026 Patrik Sundblom. All Rights Reserved.
 * Deterministic, executable terrain/road mesh generation for QCDS Cycling.
 * Coordinates are local metres; real-world elevation must come from a sourced route.
 */
import {selectWorldConfiguration} from './world-oracles.js';
import {buildWorldWater} from './world-water.js';
import {acceptForestFootprint} from './world-forest-footprint.mjs';
import {forestLayout,forestCandidate} from './forest-layout.mjs';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
function hash(x,z,seed){const n=Math.sin(x*127.1+z*311.7+seed*53.7)*43758.5453;return n-Math.floor(n);}
function noise(x,z,seed){
 const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);
 return lerp(lerp(hash(i,j,seed),hash(i+1,j,seed),u),lerp(hash(i,j+1,seed),hash(i+1,j+1,seed),u),v);
}
export function createWorldField(options={}){
 const oracle=selectWorldConfiguration(options);
 const seed=Number.isFinite(options.seed)?options.seed:oracle.seedNumber;
 const alpine=String(options.scene?.biome||'').includes('alpine');
 const amplitude=oracle.relief;
 const center=z=>Math.sin(z*.007+seed*.1)*8+Math.sin(z*.019+seed*.03)*2.4;
 const raw=(x,z)=>amplitude*((noise(x/160,z/160,seed)-.5)*1.6+(noise(x/47,z/47,seed+9)-.5)*.48)
   +(noise(x/12,z/12,seed+27)-.5)*1.4;
 const gradeCache=new Map();
 const roadHeight=z=>{
  if(gradeCache.has(z))return gradeCache.get(z);
  const x=center(z),radius=oracle.roadGradeSmoothing;
  // The jointly selected grade-smoothing radius changes the actual road and
  // the terrain carved beneath it, rather than remaining unused metadata.
  const y=.5*raw(x,z)+.25*(raw(center(z-radius),z-radius)+raw(center(z+radius),z+radius));
  // Bounded cache: terrain rows reuse the same grade across vertices and normals.
  // Exact coordinate keys preserve deterministic geometry and rider contact.
  if(gradeCache.size>=8192)gradeCache.clear();
  gradeCache.set(z,y);
  return y;
 };
 const width=oracle.roadWidth;
 // Reuse the road cross-section frame for terrain rows and normal samples.
 const sectionCache=new Map();
 const section=z=>{
  if(sectionCache.has(z))return sectionCache.get(z);
  const frame={x:center(z),scale:Math.hypot(1,center(z+.5)-center(z-.5))};
  if(sectionCache.size>=8192)sectionCache.clear();
  sectionCache.set(z,frame);
  return frame;
 };
 const roadDistance=(x,z)=>{
  const frame=section(z);
  return Math.abs(x-frame.x)/frame.scale;
 };
 const height=(x,z,distance=roadDistance(x,z))=>{
  // Measure the shoulder perpendicular to the local road direction.
  const t=smooth(clamp((distance-width/2)/Math.max(.01,oracle.shoulderWidth),0,1));
  // Outside the graded verge, road elevation cannot affect terrain.
  // Inside the asphalt, raw terrain noise cannot affect the road.
  if(t===1)return raw(x,z);
  if(t===0)return roadHeight(z);
  return lerp(roadHeight(z),raw(x,z),t);
 };
 const road=z=>{
  const d=1.5,x=center(z),y=roadHeight(z);
  const tangent=[(center(z+d)-center(z-d))/(2*d),(roadHeight(z+d)-roadHeight(z-d))/(2*d),1];
  const len=Math.hypot(...tangent);
  return {x,y,z,tangent:tangent.map(v=>v/len),width};
 };
 return {oracle,seed,width,height,road,center,roadHeight,roadDistance};
}
/** Jointly constrained tree instances: the SAME height field, road clearance,
 * vegetation density and selected world oracle control every placement. */
export function buildWorldForest(field,{length=300,halfWidth=110,water=null}={}){
 // Water is selected from the same world field before vegetation is placed.
 // Reject trunks whose footprints intersect flooded cells, including shore edges.
 const flooded=[];
 if(water?.count)for(let i=0;i<water.positions.length;i+=12){
  const p=water.positions;flooded.push([Math.min(p[i],p[i+3]),Math.max(p[i],p[i+3]),Math.min(p[i+2],p[i+8]),Math.max(p[i+2],p[i+8])]);
 }
 const trunks={positions:[],normals:[],indices:[]},crowns={positions:[],normals:[],indices:[]};
 const instances=[]; // QCDS-accepted world-space tree footprints; shared by all vegetation layers.
 const density=field.oracle.forestDensity;
 const alpineBiome=field.oracle.relief>=24;
 const layout=forestLayout(field.oracle);
 const spacing=layout.spacing;
 // Forest geometry is forbidden in biomes rejected by the joint world oracle.
 // For valid forest biomes, density controls actual instance count, not only metadata.
 const enabled=density>0;
 // Camera-independent woody branches connect each accepted crown lobe to its trunk.
 // Branches are actual triangles in the SAME forest mesh and world coordinate frame.
 const branch=(ax,ay,az,bx,by,bz,radius)=>{
  const dx=bx-ax,dy=by-ay,dz=bz-az,len=Math.hypot(dx,dy,dz);
  if(!(len>1e-5))return;
  const tx=dx/len,ty=dy/len,tz=dz/len;
  const rx=tz,rz=-tx,rl=Math.hypot(rx,rz);
  // Use an exactly perpendicular fallback even for nearly vertical branches.
  const fallbackLength=Math.hypot(ty,tx);
  const ux=rl>1e-5?rx/rl:ty/fallbackLength,uy=rl>1e-5?0:-tx/fallbackLength,uz=rl>1e-5?rz/rl:0;
  const vx=ty*uz-tz*uy,vy=tz*ux-tx*uz,vz=tx*uy-ty*ux;
  const sides=8,base=trunks.positions.length/3;
  const taper=.42*radius/len;
  for(let end=0;end<2;end++)for(let k=0;k<sides;k++){
   const angle=2*Math.PI*k/sides,c=Math.cos(angle),s=Math.sin(angle);
   const nx=ux*c+vx*s,ny=uy*c+vy*s,nz=uz*c+vz*s;
   const r=radius*(end?.58:1);
   trunks.positions.push((end?bx:ax)+nx*r,(end?by:ay)+ny*r,(end?bz:az)+nz*r);
   const normalLength=Math.hypot(1,taper);
   trunks.normals.push((nx+tx*taper)/normalLength,(ny+ty*taper)/normalLength,(nz+tz*taper)/normalLength);
  }
  for(let k=0;k<sides;k++){
   const a=base+k,b=base+(k+1)%sides,c=a+sides,d=b+sides;
   trunks.indices.push(a,b,c,b,d,c);
  }
  // Close the exposed branch tip with a flat normal independent of bark shading.
  const tip=trunks.positions.length/3;
  trunks.positions.push(bx,by,bz);trunks.normals.push(tx,ty,tz);
  for(let k=0;k<sides;k++){
   const i=(base+sides+k)*3;
   trunks.positions.push(trunks.positions[i],trunks.positions[i+1],trunks.positions[i+2]);
   trunks.normals.push(tx,ty,tz);
  }
  for(let k=0;k<sides;k++)trunks.indices.push(tip,tip+1+k,tip+1+(k+1)%sides);
 };
 const crown=(cx,cy,cz,radius,height,seed,conifer=false)=>{
  // Five continuous, non-billboard rings: the same world mesh survives any camera pose.
  // Shape variation is deterministic and never changes the shared placement oracle.
  const sides=14;
  // Layered evergreen whorls rather than the rounded broadleaf silhouette.
  const levels=conifer?[0,.10,.19,.23,.38,.43,.58,.63,.77,.82,.94,1]:[0,.12,.28,.47,.65,.82,1];
  const profile=conifer?[.32,1,.56,.83,.43,.64,.31,.44,.19,.28,.07,.012]:[.46,.76,1,.98,.77,.46,.04];
  const base=crowns.positions.length/3;
  const phase=hash(cx*.13,cz*.13,seed)*Math.PI*2;
  for(let layer=0;layer<levels.length;layer++)for(let k=0;k<sides;k++){
   const angle=k*Math.PI*2/sides,dx=Math.cos(angle),dz=Math.sin(angle);
   const shape=1+.12*Math.sin(angle*3+phase+layer*.7)+.065*Math.cos(angle*5-phase*.6+layer*.4);
   const rad=radius*profile[layer]*shape;
   crowns.positions.push(cx+dx*rad,cy+height*levels[layer],cz+dz*rad);
   // Normals are reconstructed from the final triangles below, not guessed from a cone.
   crowns.normals.push(0,0,0);
  }
  const indexStart=crowns.indices.length;
  for(let layer=0;layer<levels.length-1;layer++)for(let k=0;k<sides;k++){
   const a=base+layer*sides+k,b=base+layer*sides+(k+1)%sides,c=a+sides,d=b+sides;
   crowns.indices.push(a,c,b,b,c,d);
  }
  // Close the canopy at both ends: open rings expose the sky when viewed
  // from below or from an elevated camera. Share rim vertices for smooth lighting.
  const bottom=crowns.positions.length/3,top=bottom+1;
  crowns.positions.push(cx,cy,cz,cx,cy+height,cz);
  crowns.normals.push(0,0,0,0,0,0);
  const last=base+(levels.length-1)*sides;
  for(let k=0;k<sides;k++){
   const next=(k+1)%sides;
   crowns.indices.push(bottom,base+k,base+next,top,last+next,last+k);
  }
  // Area-weighted normals follow the actual QCDS-selected, irregular 3D canopy.
  // This keeps lighting stable across camera perspectives and world seeds.
  for(let i=indexStart;i<crowns.indices.length;i+=3){
   const ids=[crowns.indices[i],crowns.indices[i+1],crowns.indices[i+2]];
   const a=ids[0]*3,b=ids[1]*3,c=ids[2]*3,p=crowns.positions;
   const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2];
   const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
   const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
   for(const id of ids){const j=id*3;crowns.normals[j]+=nx;crowns.normals[j+1]+=ny;crowns.normals[j+2]+=nz;}
  }
  for(let i=base*3;i<crowns.normals.length;i+=3){
   const nx=crowns.normals[i],ny=crowns.normals[i+1],nz=crowns.normals[i+2];
   const n=Math.hypot(nx,ny,nz);
   if(n>1e-9){crowns.normals[i]=nx/n;crowns.normals[i+1]=ny/n;crowns.normals[i+2]=nz/n;}
   else {crowns.normals[i]=0;crowns.normals[i+1]=1;crowns.normals[i+2]=0;}
  }
 };
 let count=0;
 for(let z=14;enabled&&z<length-12;z+=spacing){
  for(let side of [-1,1])for(let lane=0;lane<layout.belts.length;lane++){
   const jitter=noise(side*9+lane,z*.14,field.seed+103);
   if(jitter>density)continue;
   const candidate=forestCandidate(field,z,side,lane,jitter);
   const zz=candidate.z,x=candidate.x;
   if(Math.abs(x)>halfWidth-5)continue;
   // Trees cannot occupy the road or its QCDS-selected graded shoulder.
   if(Math.abs(x-field.center(zz))<candidate.clearance)continue;
   const ground=field.height(x,zz),height=10+noise(x*.1,zz*.1,field.seed+55)*11;
   const crownRadius=2.0+height*.17;
   if(flooded.some(([x0,x1,z0,z1])=>x+crownRadius>x0&&x-crownRadius<x1&&zz+crownRadius>z0&&zz-crownRadius<z1))continue;
   // Whole-canopy disk uses the same QCDS terrain, road and water as the mesh.
   if(!acceptForestFootprint(field,{x,z:zz,radius:crownRadius,water}))continue;
   // Sink the trunk base below the lowest nearby ground sample so trees
   // remain rooted on steep slopes instead of exposing a floating base.
   const trunkRadius=.24+height*.012;
   let rootY=ground;
   for(let k=0;k<8;k++){
    const angle=k*Math.PI/4;
    rootY=Math.min(rootY,field.height(x+Math.cos(angle)*trunkRadius*1.55,zz+Math.sin(angle)*trunkRadius*1.55));
   }
   rootY-=.06;
   // Continue the woody stem into the crown so branches remain attached
   // even when the lower foliage is viewed from the road.
   const stemTop=ground+height*.58;
   // A continuous tapered stem with a wider root flare and a narrower upper bole.
   // Shared ring vertices prevent cracks and keep lighting continuous.
   {
    const sides=10,base=trunks.positions.length/3;
    const levels=[0,Math.min(.12,.65/(stemTop-rootY)),.48,1];
    const radii=[1.55,1,.65,.14];
    for(let j=0;j<levels.length;j++)for(let k=0;k<sides;k++){
     const angle=k*2*Math.PI/sides,dx=Math.cos(angle),dz=Math.sin(angle);
     const lo=Math.max(0,j-1),hi=Math.min(levels.length-1,j+1);
     const taper=(radii[lo]-radii[hi])*trunkRadius/((levels[hi]-levels[lo])*(stemTop-rootY));
     const n=Math.hypot(1,taper);
     trunks.positions.push(x+dx*trunkRadius*radii[j],rootY+levels[j]*(stemTop-rootY),zz+dz*trunkRadius*radii[j]);
     trunks.normals.push(dx/n,taper/n,dz/n);
    }
    for(let j=0;j<levels.length-1;j++)for(let k=0;k<sides;k++){
     const a=base+j*sides+k,b=base+j*sides+(k+1)%sides,c=a+sides,d=b+sides;
     trunks.indices.push(a,c,b,b,c,d);
    }
    // Close the upper stem with a separate rim so cap normals do not
    // flatten the smooth bark lighting. The root remains buried.
    const cap=trunks.positions.length/3;
    trunks.positions.push(x,stemTop,zz);
    trunks.normals.push(0,1,0);
    const rim=base+(levels.length-1)*sides;
    for(let k=0;k<sides;k++){
     const i=(rim+k)*3;
     trunks.positions.push(trunks.positions[i],trunks.positions[i+1],trunks.positions[i+2]);
     trunks.normals.push(0,1,0);
    }
    for(let k=0;k<sides;k++)trunks.indices.push(cap,cap+1+(k+1)%sides,cap+1+k);
   }
   // Three overlapping, camera-independent 3D foliage volumes per accepted tree.
   // Their shared trunk/footprint comes from the SAME accepted world oracle.
   const conifer=alpineBiome||hash(x*.21,zz*.21,field.seed+193)<.58;
   crown(x,ground+height*.24,zz,crownRadius,height*.76,field.seed,conifer);
   const phase=hash(x*.17,zz*.17,field.seed+71)*Math.PI*2;
   for(let lobe=0;lobe<(conifer?0:2);lobe++){
    const a=phase+lobe*Math.PI;
    // Two tapered 3D branches support the QCDS-selected lateral canopy lobes.
    branch(x,ground+height*.31,zz,
      x+Math.cos(a)*crownRadius*.40,ground+height*(.48+lobe*.09),
      zz+Math.sin(a)*crownRadius*.40,.12+height*.007);
    crown(x+Math.cos(a)*crownRadius*.32,
      ground+height*(.34+lobe*.09),
      zz+Math.sin(a)*crownRadius*.32,
      crownRadius*.65,height*.48,field.seed+13+lobe);
   }
   instances.push({x,z:zz,ground,height,crownRadius,clearance:candidate.clearance});
   count++;
  }
 }
 const packed=m=>({positions:new Float32Array(m.positions),normals:new Float32Array(m.normals),indices:new Uint32Array(m.indices)});
 return {trunks:packed(trunks),crowns:packed(crowns),instances,count,spacing,oracleIds:['QC-GEOMETRY-CONTINUITY','QC-ROAD-CLEARANCE','QC-FOREST-RELIEF']};
}
/** Rider frame derived from the exact road centerline and joint oracle winner.
 * This keeps heading, lean, cadence and wheel contact in one geometric frame. */
export function worldRiderPose(field,z,{lane=0,cadence=80,speedKmh=0}={}){
 const p=field.road(z),t=p.tangent;
 const heading=Math.atan2(t[0],t[2]);
 const prev=field.road(z-1.5).tangent,next=field.road(z+1.5).tangent;
 const arc=Math.hypot(field.center(z+1.5)-field.center(z-1.5),3);
 const curvature=Math.atan2(prev[2]*next[0]-prev[0]*next[2],prev[0]*next[0]+prev[2]*next[2])/arc;
 const speed=clamp(Number(speedKmh)||0,0,150)/3.6;
 const leanLimit=field.oracle.riderLeanLimit*Math.PI/180;
 const lateral=clamp(lane,-field.width*.35,field.width*.35);
 // Parallel lanes have different turning radii from the centreline.
 const laneCurvature=curvature/Math.max(.25,1-lateral*curvature);
 const lean=clamp(Math.atan(speed*speed*laneCurvature/9.81),-leanLimit,leanLimit);
 const x=p.x+Math.cos(heading)*lateral,worldZ=z-Math.sin(heading)*lateral;
 return {x,y:field.height(x,worldZ)+.05,z:worldZ,heading,lean,
  cadence:clamp(Number(cadence)||0,0,200),curvature:laneCurvature,worldSeed:field.oracle.worldSeed};
}
export function buildWorldMesh(options={}){
 const field=createWorldField(options),step=clamp(options.step||6,1,24);
 const halfWidth=clamp(options.halfWidth||96,12,1000),length=clamp(options.length||240,24,4000);
 // An even column count guarantees a centreline terrain vertex on every row.
 // Keep at least eight columns so narrow worlds still resolve both shoulders.
 const cols=Math.max(8,2*Math.ceil(halfWidth/step)),rows=Math.ceil(length/step);
 const positions=[],normals=[],indices=[],roadPositions=[],roadNormals=[],roadIndices=[];
 const pathPositions=[],pathTangents=[],pathCurvatures=[];
 // Road sampling is independent of the coarse terrain grid to avoid angular bends.
 const roadRows=Math.max(rows,Math.ceil(length/Math.min(2,Math.max(1,field.width/4))));
 // Keep terrain and road longitudinal samples aligned near the graded verge.
 // A coarse longitudinal terrain triangle can otherwise cross above the asphalt.
 const terrainRows=roadRows;
 const terrainHeight=(x,z)=>{
  const distance=field.roadDistance(x,z);
  const clearance=.08*(1-smooth(clamp((distance-field.width*.5)/Math.max(.5,field.oracle.shoulderWidth),0,1)));
  return field.height(x,z,distance)-clearance;
 };
 for(let z=0;z<=terrainRows;z++)for(let x=0;x<=cols;x++){
  const pz=length*z/terrainRows;
  // Concentrate terrain samples at the road and graded verge, while retaining
  // the same outer world bounds. Coarse triangles must not bridge the road cut.
  const center=field.center(pz),u=2*x/cols-1;
  const edge=u<0?-halfWidth:halfWidth;
  const verge=Math.min(halfWidth*.45,field.width*.5+field.oracle.shoulderWidth+2);
  const a=Math.abs(u),near=Math.min(.5,Math.max(.15,4/cols));
  const inner=center+Math.sign(u)*verge;
  const px=(Math.abs(center)+verge<halfWidth)
    ?(a<=near?lerp(center,inner,a/near):lerp(inner,edge,(a-near)/(1-near)))
    :-halfWidth+2*halfWidth*x/cols;
  // Keep the terrain below the road ribbon, including interpolated edge triangles.
  // Fade the small clearance into the graded shoulder to avoid a visible trench.
  const py=terrainHeight(px,pz);
  // Differentiate the rendered surface, including the shoulder clearance.
  const dx=terrainHeight(px+.5,pz)-terrainHeight(px-.5,pz);
  const dz=terrainHeight(px,pz+.5)-terrainHeight(px,pz-.5);
  const len=Math.hypot(dx,1,dz);
  positions.push(px,py,pz);normals.push(-dx/len,1/len,-dz/len);
 }
 for(let z=0;z<terrainRows;z++)for(let x=0;x<cols;x++){
  const a=z*(cols+1)+x,b=a+cols+1;
  indices.push(a,b,a+1,a+1,b,b+1);
 }
 for(let z=0;z<=roadRows;z++){
  const p=field.road(length*z/roadRows),tx=p.tangent[0],tz=p.tangent[2],m=Math.hypot(tx,tz);
  // Shared rider/camera/road frame: same QCDS-selected grade and geometry.
  pathPositions.push(p.x,p.y+.035,p.z);
  pathTangents.push(...p.tangent);
  const ds=1.5,prev=field.road(p.z-ds).tangent,next=field.road(p.z+ds).tangent;
  const cross=prev[2]*next[0]-prev[0]*next[2];
  const dot=prev[0]*next[0]+prev[2]*next[2];
  // Match worldRiderPose's signed heading convention; use horizontal arc
  // length rather than longitudinal Z distance for the curvature denominator.
  const arc=Math.hypot(field.center(p.z+ds)-field.center(p.z-ds),2*ds);
  pathCurvatures.push(Math.atan2(cross,dot)/arc);
  const side=[tz/m,-tx/m];
  // Sample across the road as well as along it so the ribbon follows the
  // shared height field at the centre and intermediate wheel tracks.
  const crossSections=2*Math.max(2,Math.ceil(field.width/1.5))+1;
  for(let j=0;j<crossSections;j++){
   const edge=2*j/(crossSections-1)-1;
   const ex=p.x+side[0]*field.width*.5*edge,ez=p.z+side[1]*field.width*.5*edge;
   // Sample the SAME continuous world height field at each road edge.
   // A constant centerline Y makes curved, sloping roads float above or cut through terrain.
   const roadY=field.height(ex,ez)+.035;
   roadPositions.push(ex,roadY,ez);
   // Match road lighting to the shared terrain field, including slopes and bends.
   const normalStep=Math.min(.25,field.width/16);
   // Resolve the local asphalt slope without averaging across the graded verge.
   const gx=(field.height(ex+normalStep,ez)-field.height(ex-normalStep,ez))/(2*normalStep);
   const gz=(field.height(ex,ez+normalStep)-field.height(ex,ez-normalStep))/(2*normalStep);
   const norm=Math.hypot(gx,1,gz);
   roadNormals.push(-gx/norm,1/norm,-gz/norm);
  }
  if(z<roadRows)for(let j=0;j<crossSections-1;j++){
   const a=z*crossSections+j,b=a+crossSections;
   roadIndices.push(a,b,a+1,a+1,b,b+1);
  }
 }
 const water=buildWorldWater(field,{length,halfWidth,enabled:options.route?.demo===true&&/alpine/i.test(String(options.route?.id||''))});
 return {field,water,forest:buildWorldForest(field,{length,halfWidth,water}),terrain:{positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint32Array(indices)},
  road:{positions:new Float32Array(roadPositions),normals:new Float32Array(roadNormals),indices:new Uint32Array(roadIndices),
   path:{positions:new Float32Array(pathPositions),tangents:new Float32Array(pathTangents),curvatures:new Float32Array(pathCurvatures)}},
  dimensions:{cols,rows:terrainRows,length,halfWidth},synthetic:true};
}
