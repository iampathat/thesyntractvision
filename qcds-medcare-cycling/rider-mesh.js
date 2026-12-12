/* © 2026 Patrik Sundblom. All Rights Reserved.
 * Articulated cycling mesh, procedural fallback until licensed rigged GLB is available.
 * Local metres: bicycle rolls along +Z. Cadence drives cranks, knees and feet.
 */
const PI=Math.PI;
function builder(){const p=[],n=[],idx=[],groups=[];return {p,n,idx,
 material(name){groups.push({name,start:idx.length});},
 tube(a,b,r=0.035,sides=9){const axis=b.map((v,i)=>v-a[i]),length=Math.hypot(...axis);if(length<1e-5)return;const t=axis.map(v=>v/length),helper=Math.abs(t[1])<.9?[0,1,0]:[1,0,0];let u=[t[1]*helper[2]-t[2]*helper[1],t[2]*helper[0]-t[0]*helper[2],t[0]*helper[1]-t[1]*helper[0]];let m=Math.hypot(...u);u=u.map(v=>v/m);const v=[t[1]*u[2]-t[2]*u[1],t[2]*u[0]-t[0]*u[2],t[0]*u[1]-t[1]*u[0]];const base=p.length/3;for(const end of [a,b])for(let k=0;k<sides;k++){const angle=2*PI*k/sides,normal=u.map((x,i)=>x*Math.cos(angle)+v[i]*Math.sin(angle));p.push(...end.map((x,i)=>x+r*normal[i]));n.push(...normal);}for(let k=0;k<sides;k++){const j=(k+1)%sides;idx.push(base+k,base+j,base+sides+k,base+j,base+sides+j,base+sides+k);}},
 torus(center,radius,tread,transform){const base=p.length/3,major=64,minor=12;
 for(let j=0;j<=major;j++)for(let k=0;k<=minor;k++){
 const a=2*PI*j/major,t=2*PI*k/minor,normal=[Math.sin(t),Math.cos(t)*Math.cos(a),Math.cos(t)*Math.sin(a)];
 const q=[center[0]+tread*normal[0],center[1]+radius*Math.cos(a)+tread*normal[1],center[2]+radius*Math.sin(a)+tread*normal[2]];
 const origin=transform(...q),end=transform(...q.map((v,i)=>v+normal[i]));
 p.push(...origin);n.push(...end.map((v,i)=>v-origin[i]));
 }
 for(let j=0;j<major;j++)for(let k=0;k<minor;k++){const a=base+j*(minor+1)+k,c=a+minor+1;idx.push(a,a+1,c,a+1,c+1,c);}
 },
 ellipsoid(center,radii,transform,tilt=0){const base=p.length/3,rows=12,cols=18;
 for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++){
 const a=PI*j/rows,b=2*PI*k/cols,unit=[Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b)];
 const local=unit.map((v,i)=>v*radii[i]),normal=unit.map((v,i)=>v/radii[i]);
 const rotate=v=>[v[0],v[1]*Math.cos(tilt)-v[2]*Math.sin(tilt),v[1]*Math.sin(tilt)+v[2]*Math.cos(tilt)];
 const q=rotate(local),nn=rotate(normal),origin=transform(...center),end=transform(...center.map((v,i)=>v+nn[i])),m=Math.hypot(...end.map((v,i)=>v-origin[i]))||1;
 p.push(...transform(...center.map((v,i)=>v+q[i])));n.push(...end.map((v,i)=>(v-origin[i])/m));
 }
 for(let j=0;j<rows;j++)for(let k=0;k<cols;k++){const a=base+j*(cols+1)+k,c=a+cols+1;idx.push(a,c,a+1,a+1,c,c+1);}
 },
 finish(){return {positions:new Float32Array(p),normals:new Float32Array(n),indices:new Uint32Array(idx),groups:groups.map((g,i)=>({...g,count:(groups[i+1]?.start??idx.length)-g.start}))};}};}
function segment(b,a,c,r){b.tube(a,c,r);}
// Tapered anatomical volumes aligned with the actual articulated bone.
function limb(b,a,c,width,depth){const center=a.map((v,i)=>(v+c[i])/2),d=c.map((v,i)=>v-a[i]),len=Math.hypot(...d);if(len<1e-5)return;const y=d.map(v=>v/len),h=Math.abs(y[0])<.9?[1,0,0]:[0,0,1],dot=h.reduce((v,k,i)=>v+k*y[i],0),x=h.map((v,i)=>v-dot*y[i]),m=Math.hypot(...x);for(let i=0;i<3;i++)x[i]/=m;const z=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];b.ellipsoid([0,0,0],[width,len*.60,depth],(u,v,w)=>center.map((q,i)=>q+x[i]*u+y[i]*v+z[i]*w));}
export function buildRiderMesh({cadence=80,time=0,offset=0,roadHeight=0,lean=0,wheelPhase=0}={}){
 const b=builder(),phase=time*Math.max(0,cadence)/60*2*PI+offset;
 const P=(x,y,z)=>[x*Math.cos(lean)+y*Math.sin(lean),roadHeight+y*Math.cos(lean)-x*Math.sin(lean),z];
 const backZ=0,frontZ=1.06,wheelY=.375,wheelR=.35;
 b.material('rubber');
 // Continuous toroidal tires: shared vertices and smooth radial normals, no segmented tube joints.
 for(const z of [backZ,frontZ])b.torus([0,wheelY,z],wheelR,.025,P);
 // Hub, radial spokes and a distinct inner rim make the wheels readable in perspective.
 b.material('metal');
 for(const z of [backZ,frontZ]){
  b.torus([0,wheelY,z],.319,.012,P);
  segment(b,P(-.065,wheelY,z),P(.065,wheelY,z),.035);
  for(let k=0;k<16;k++){
   const a=k*2*PI/16+wheelPhase;
   segment(b,P(k%2?.045:-.045,wheelY,z),P(0,wheelY+.325*Math.cos(a),z+.325*Math.sin(a)),.0045);
  }
 }
 b.material('frame');
 const crank=P(0,.48,.48),seat=P(0,.99,.38),steer=P(0,.95,.9),front=P(0,wheelY,frontZ),rear=P(0,wheelY,backZ);
 for(const [a,c,r] of [[rear,crank,.035],[crank,seat,.035],[seat,rear,.035],[seat,steer,.032],[crank,steer,.032],[steer,front,.034]])segment(b,a,c,r);
 // Drivetrain: chainring and rear sprocket on the drive side, with a continuous chain loop.
 b.material('metal');
 b.torus([.085,.48,.48],.098,.009,P);
 b.torus([.085,wheelY,backZ],.044,.007,P);
 for(let k=0;k<5;k++){const a=k*2*PI/5+phase;segment(b,P(.085,.48,.48),P(.085,.48+.087*Math.cos(a),.48+.087*Math.sin(a)),.009);}
 b.material('rubber');
 const chainA=[.085,.48,.48],chainB=[.085,wheelY,backZ];
 const cy=chainB[1]-chainA[1],cz=chainB[2]-chainA[2],cl=Math.hypot(cy,cz);
 const uy=cy/cl,uz=cz/cl,vy=-uz,vz=uy,ratio=(.098-.044)/cl;
 for(const side of [-1,1]){
  const ny=uy*ratio+side*vy*Math.sqrt(1-ratio*ratio),nz=uz*ratio+side*vz*Math.sqrt(1-ratio*ratio);
  segment(b,P(.085,chainA[1]+.098*ny,chainA[2]+.098*nz),P(.085,chainB[1]+.044*ny,chainB[2]+.044*nz),.005);
 }
 // Saddle and drop handlebar are actual connected bicycle components.
 b.material('rubber');
 b.ellipsoid([0,1.005,.34],[.083,.028,.115],P);
 b.ellipsoid([0,1.005,.44],[.035,.023,.09],P);
 segment(b,P(0,.95,.9),P(0,1.04,1.0),.022);
 segment(b,P(-.21,1.04,1.0),P(.21,1.04,1.0),.019);
 for(const side of [-1,1]){
  segment(b,P(side*.21,1.04,1.0),P(side*.21,.98,1.13),.019);
  segment(b,P(side*.21,.98,1.13),P(side*.21,.91,1.04),.019);
 }
 // Paired fork blades and rear stays connect the hubs on both sides.
 b.material('frame');
 for(const side of [-1,1]){
  segment(b,P(side*.055,wheelY,frontZ),P(side*.035,.91,.92),.019);
  segment(b,P(side*.055,wheelY,backZ),P(side*.07,.48,.48),.018);
  segment(b,P(side*.055,wheelY,backZ),P(0,.92,.38),.017);
 }
 const shoulders=P(0,1.43,.66),head=P(0,1.65,.74);
 // Rounded anatomical volumes follow the rider's forward racing posture.
 b.material('shorts');
 b.ellipsoid([0,1.15,.35],[.155,.115,.13],P);
 b.material('jersey');
 // Continuous fitted jersey: cross sections follow the spine from waist to shoulders.
 const rings=[[1.15,.35,.135,.095],[1.20,.40,.145,.105],[1.27,.48,.16,.12],[1.34,.56,.185,.125],[1.41,.63,.195,.105],[1.46,.67,.145,.08],[1.49,.69,.065,.055]];
 const sides=24,base=b.p.length/3;
 for(let j=0;j<rings.length;j++){
  const [y,z,w,d]=rings[j];
  for(let k=0;k<sides;k++){
   const a=2*PI*k/sides, nx=Math.cos(a), nz=Math.sin(a);
   const q=P(w*nx,y-d*nz*.68,z+d*nz*.73);
   const e=P(w*nx+nx,y-d*nz*.68-nz*.68,z+d*nz*.73+nz*.73);
   b.p.push(...q);b.n.push(...e.map((v,i)=>v-q[i]));
  }
 }
 for(let j=0;j<rings.length-1;j++)for(let k=0;k<sides;k++){
  const a=base+j*sides+k, next=base+j*sides+(k+1)%sides;
  b.idx.push(a,next,a+sides,next,next+sides,a+sides);
 }
 b.ellipsoid([0,1.49,.69],[.065,.045,.055],P,.55);
 // Rear jersey pockets and contrasting central panel follow the racing posture.
 b.material('shorts');
 for(const x of [-.105,0,.105]) b.ellipsoid([x,1.23,.365],[.049,.073,.018],P,.79);
 b.material('jersey');
 b.material('skin');
 limb(b,shoulders,head,.052,.055);
 // Each leg is a two-bone IK chain, constrained by moving pedal and hip.
 for(const side of [-1,1]){
  const hip=P(side*.12,1.13,.35);
  const pedal=P(side*.18,.48+.17*Math.sin(phase+side*PI/2),.48+.17*Math.cos(phase+side*PI/2));
  // Crank arms and pedal platforms move with the same phase as the articulated feet.
  b.material('metal');
  segment(b,crank,P(side*.18,.48,.48),.019);
  segment(b,P(side*.18,.48,.48),pedal,.018);
  segment(b,P(side*.18-.055,.48+.17*Math.sin(phase+side*PI/2),.48+.17*Math.cos(phase+side*PI/2)),P(side*.18+.055,.48+.17*Math.sin(phase+side*PI/2),.48+.17*Math.cos(phase+side*PI/2)),.016);
  // Solve the sagittal two-link leg against the actual pedal, preserving limb lengths.
  const a=phase+side*PI/2,py=.48+.17*Math.sin(a),pz=.48+.17*Math.cos(a);
  const dy=py-1.13,dz=pz-.35,d=Math.hypot(dy,dz)||.001;
  const thigh=.43,along=d/2,bend=Math.sqrt(Math.max(0,thigh*thigh-along*along));
  const knee=P(side*.15,1.13+dy/d*along+dz/d*bend,.35+dz/d*along-dy/d*bend);
  b.material('shorts');
  limb(b,hip,hip.map((v,i)=>v+(knee[i]-v)*.68),.086,.092);
  b.material('skin');
  limb(b,hip.map((v,i)=>v+(knee[i]-v)*.68),knee,.069,.073);limb(b,knee,pedal,.052,.065);
  const aKnee=[side*.15,1.13+dy/d*along+dz/d*bend,.35+dz/d*along-dy/d*bend];
  b.ellipsoid(aKnee,[.074,.074,.074],P);
  b.material('rubber');
  b.ellipsoid([side*.18,py+.025,pz+.065],[.048,.043,.115],P,-.08);
  b.material('shorts');
  b.ellipsoid([side*.18,py+.075,pz-.015],[.045,.075,.045],P);
  const shoulder=P(side*.16,1.43,.66),elbow=P(side*.19,1.17,.78),hand=P(side*.21,1.04,1.00);
  b.material('jersey');
  const sleeve=shoulder.map((v,i)=>v+(elbow[i]-v)*.40);
  limb(b,shoulder,sleeve,.071,.075);
  b.material('skin');
  limb(b,sleeve,elbow,.052,.058);limb(b,elbow,hand,.041,.048);
  b.material('rubber');
  segment(b,P(side*.19,1.04,.97),P(side*.19,1.04,1.08),.03);
 }
 // Rounded head, helmet shell and projecting visor instead of a transverse cylinder.
 b.material('skin');
 b.ellipsoid([0,1.61,.76],[.092,.125,.105],P,.12);
 b.material('helmet');
 b.ellipsoid([0,1.69,.75],[.112,.078,.143],P,.12);
 b.material('rubber');
 b.ellipsoid([0,1.655,.855],[.106,.018,.065],P,-.10);
 for(const x of [-.065,0,.065])b.ellipsoid([x,1.755-Math.abs(x)*.25,.75],[.013,.009,.075],P,.12);
 b.ellipsoid([0,1.625,.85],[.089,.027,.035],P);
 b.material('skin');
 for(const side of [-1,1])b.ellipsoid([side*.088,1.605,.75],[.018,.032,.024],P);
 return b.finish();
}
