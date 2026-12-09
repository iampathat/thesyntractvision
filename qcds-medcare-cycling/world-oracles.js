/* © 2026 Patrik Sundblom. All Rights Reserved.
 * Unified scene decisions for the existing QCDS Cycling WebGL renderer.
 * Explicit classical oracles: unknown provenance is never invented.
 */
function worldSeedNumber(value){const text=String(value??'qcds-baseline');let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0)%1000000+1;}
const number=(v,f=0)=>v==null||v===''?f:Number.isFinite(Number(v))?Number(v):f;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function evaluateWorldOracles({scene={},route=null,routeGeometry=false,quality='high',snapshot=null,time=0}={}){
 const st=scene.state||{},q=['low','medium','high','ultra'].indexOf(quality);
 const level=Math.max(0,q),demo=route?.demo===true,real=!!route&&!demo;
 const requestedBiome=String(scene.biome||'countryside').toLowerCase();
 // Auto is a selection request, not a literal biome: keep the joint oracle
 // decision coherent across forest, terrain, material and render geometry.
 const biome=requestedBiome==='auto'?(demo?'forest':'countryside'):requestedBiome;
 const vegetation=String(st.vegetation||'medium');
 const surface=String(st.surface||'unknown');
 const light=String(st.lighting||'day');
 const foggy=/hazy|fog|mist|dimma|disig/i.test(String(st.atmosphere||''))||/fog|mist|dimma|disig/i.test(String(st.weather||''));
 const progressKm=clamp(number(snapshot?.player?.km),0,1e6);
 const speedKmh=clamp(number(snapshot?.player?.speedKmh),0,150);
 const watts=clamp(number(snapshot?.player?.watts),0,3000);
 const grade=clamp(number(snapshot?.player?.grade??st.grade),-35,35);
 const forest=/^(forest|alpine|mountain|countryside|woodland)$/.test(biome);
 const decisions=[
  {id:'QC-WORLD-ROAD',met:routeGeometry,reason:'Road curvature follows available route coordinates'},
  {id:'QC-WORLD-PROVENANCE',met:real&&routeGeometry,reason:'Only sourced coordinates are treated as real route geometry'},
  {id:'QC-WORLD-TERRAIN',met:routeGeometry,reason:'Terrain uses route geometry when available; otherwise synthetic'},
  {id:'QC-WORLD-MATERIAL',met:surface!=='unknown',reason:'Material follows explicit surface state'},
  {id:'QC-WORLD-LIGHT',met:light!=='unknown',reason:'Light follows explicit scene lighting'},
  {id:'QC-WORLD-SHADOW',met:light!=='unknown',reason:'World-space shadow contrast follows scene lighting'},
  {id:'QC-WORLD-RIDER',met:!!snapshot?.player,reason:'Rider animation follows the same race snapshot'},
  {id:'QC-WORLD-FOREST',met:forest,reason:'Biome supports vegetation'},
  {id:'QC-WORLD-WATER',met:demo&&/alpine/i.test(String(route?.id||'')),reason:'Water is synthetic unless geographic evidence is available'}
 ];
 const stride=(level===3?18:level===2?23:level===1?35:55)*(vegetation==='dense'?.65:vegetation==='sparse'?1.65:1);
 const qualityRange=[135,205,300,380][level];
 const range=foggy?Math.min(165,qualityRange):qualityRange;
 return Object.freeze({
  geometryQuality:['low','medium','high','ultra'][level],
  routeGeometry:!!routeGeometry,sourceReal:real,renderingIsSynthetic:!real||!routeGeometry,
  foliageCount:forest?Math.round(range/stride)*(biome==='forest'?6:4):0,
  vegetationRange:range,treeStride:stride,
  meadowCount:forest?Math.min([12,32,98,136][level],Math.floor(range/3)):0,
  cinematicBlend:demo,waterIllustration:demo&&/alpine/i.test(String(route?.id||'')),
  surface,light,foggy,grade,progressKm,speedKmh,watts,
  riderMotionHz:clamp(number(snapshot?.player?.cadence,0)/60,0,3),
  shadowStrength:light==='late'?.74:light==='night'?.12:.48,
  checks:decisions,topK:decisions.filter(d=>d.met).slice(0,5),
  scope:'EXPLICIT CLASSICAL WORLD ORACLES, NOT VERIFIED QUANTUM QCDS'
 });
}

/**
 * Joint QCDS world selection. Every candidate is a COMPLETE configuration:
 * road grade, terrain relief, shoulder blend, vegetation density, sunlight,
 * fog, surface wetness and rider lean are evaluated in one shared state.
 * Hard constraints reject inconsistent candidates before weighted ranking.
 * This is deterministic classical oracle evaluation, not quantum execution.
 */
export function selectWorldConfiguration(input={}){
 const scene=input.scene||{},st=scene.state||{};
 const base=evaluateWorldOracles(input);
 const requestedBiome=String(scene.biome||'countryside').toLowerCase();
 const biome=requestedBiome==='auto'?(input.route?.demo===true?'forest':'countryside'):requestedBiome;
 const alpine=/alpine|mountain/.test(biome);
 const supportsForest=/^(forest|alpine|mountain|countryside|woodland)$/.test(biome);
 const weather=String(st.weather||'').toLowerCase();
 const wet=/rain|sleet|drizzle|thunderstorm|regn|duggregn|åska/.test(weather)&&!/blizzard|snowstorm|snöstorm/.test(weather);
 const snow=/snow|blizzard|winter|snö/.test(weather)||/winter|snow/.test(String(st.season||'').toLowerCase());
 const foggy=base.foggy;
 const late=/late|sunset|dawn/i.test(String(st.lighting||''));
 const speed=base.speedKmh,grade=base.grade;
 const worldSeed=String(input.worldSeed??'qcds-baseline');
 const seedNumber=worldSeedNumber(worldSeed);
 const choices=[];
 const reliefs=alpine?[24,36,48]:[8,14,22];
 const shoulderWidths=[4,7,11];
 const hazeLevels=foggy?[.48,.7]:[.1,.22];
 const densities=st.vegetation==='sparse'?[.2,.35]:st.vegetation==='dense'?[.75,.8,.85,.9,1]:[.5,.65,.7,.85];
 const wetnessLevels=wet?[.65,1]:[0];
 const night=base.light==='night';
 // Night has no above-horizon direct sun; retain ambient light in the renderer.
 const sun=night?[.25,-.18,-.95]:late?[.78,.3,-.54]:[-.35,.86,-.43];
 const sunLength=Math.hypot(...sun);
 for(const relief of reliefs)for(const shoulder of shoulderWidths)for(const haze of hazeLevels)for(const density of densities)for(const roadWetness of wetnessLevels){
  const forestDensity=supportsForest?density:0;
  const candidate={
   relief,shoulderWidth:shoulder,roadWidth:6.6,roadGradeSmoothing:shoulder>=7?14:8,
   forestDensity,vegetationRange:base.vegetationRange,
   sunDirection:sun.map(x=>x/sunLength),fogDensity:haze,
   surfaceRoughness:wet?.48:snow?.62:.83,roadWetness,
   snowCover:snow?(alpine?.94:.78):0,
   season:snow?'winter':String(st.season||'temperate'),
   riderLeanLimit:Math.max(3,14-speed*.08),
   shadowStrength:base.shadowStrength,
   cadenceHz:base.riderMotionHz,
   provenance:base.renderingIsSynthetic?'synthetic':'route-derived'
  };
  const constraints=[
   {id:'QC-GEOMETRY-CONTINUITY',met:shoulder>=relief/7},
   {id:'QC-ROAD-CLEARANCE',met:shoulder>=candidate.roadWidth*.5},
   {id:'QC-WEATHER-MATERIAL',met:(!wet||candidate.surfaceRoughness<=.55)&&(!wet||roadWetness>=.65)&&(!snow||wet||roadWetness===0)},
   {id:'QC-WINTER-COVER',met:!snow||(candidate.snowCover>=.7&&candidate.snowCover<=1)},
   {id:'QC-FOREST-RELIEF',met:!alpine||forestDensity<=Math.max(.35,1-relief/200)},
   {id:'QC-BIOME-FOREST',met:supportsForest||forestDensity===0},
   {id:'QC-VEGETATION-STATE',met:!supportsForest||st.vegetation!=='dense'||forestDensity>=(alpine?Math.min(.85,Math.max(.35,1-relief/200))-.02:.85)},
   {id:'QC-ATMOSPHERE-VISIBILITY',met:!foggy||haze>=.45},
   {id:'QC-RIDER-SAFETY',met:candidate.riderLeanLimit>=3},
   {id:'QC-PROVENANCE',met:!base.renderingIsSynthetic||candidate.provenance==='synthetic'}
  ];
  const valid=constraints.every(x=>x.met);
  const targetRelief=reliefs[seedNumber%reliefs.length];
  const score=100-Math.abs(relief-targetRelief)*.75-Math.abs(shoulder-7)*1.5-
   Math.abs(haze-(foggy?.6:.1))*16-
   Math.abs(forestDensity-(st.vegetation==='dense'?(alpine?.85:1):st.vegetation==='sparse'?.3:(alpine?.65:.7)))*12-Math.abs(roadWetness-(wet?1:0))*3;
  choices.push({candidate,valid,score,constraints});
 }
 const ranked=choices.filter(x=>x.valid).sort((a,b)=>b.score-a.score||
  a.candidate.relief-b.candidate.relief||a.candidate.shoulderWidth-b.candidate.shoulderWidth);
 if(!ranked.length)throw Error('No QCDS world configuration satisfies joint constraints');
 // Classical amplitude simulation over explicit valid world states.
 // Each independent lane excludes its own previous selection.
 const lanes=4, votes=new Map(), traces=[];
 const laneHistory=Array.from({length:lanes},()=>new Set());
 const randomUnit=(lane,width,pass)=>worldSeedNumber(`${worldSeed}:${lane}:${width}:${pass}`)/1000001;
 let pool=ranked.slice(0,64);
 for(const width of [64,32,16,8,1]){
  const inputWidth=pool.length;
  const mass=new Map();
  for(let lane=0;lane<lanes;lane++){
   const excluded=new Set([...laneHistory[lane]].filter(x=>pool.includes(x)));
   // Re-entry retains exclusions until they would exhaust the surviving pool.
   if(excluded.size>=pool.length)excluded.clear();
   for(let pass=0;pass<Math.min(2,pool.length);pass++){
    let active=pool.filter(x=>!excluded.has(x));
    if(!active.length){excluded.clear();active=pool.slice();}
    const n=active.length;
    const best=Math.max(...active.map(x=>x.score));
    const marked=active.map(x=>x.score>=best-0.25);
    const k=marked.filter(Boolean).length;
    const theta=Math.asin(Math.sqrt(k/n));
    const m=Math.max(0,Math.floor(Math.PI/(4*theta)-0.5));
    const a=active.map(()=>1/Math.sqrt(n));
    for(let j=0;j<m;j++){
     for(let i=0;i<n;i++)if(marked[i])a[i]=-a[i];
     const mean=a.reduce((u,v)=>u+v,0)/n;
     for(let i=0;i<n;i++)a[i]=2*mean-a[i];
    }
    let selected=n-1, cumulative=0, sampled=false;
    const draw=randomUnit(lane,width,pass);
    for(let i=0;i<n;i++){
     const p=a[i]*a[i];
     mass.set(active[i],(mass.get(active[i])||0)+p);
     cumulative+=p;
     if(!sampled&&draw<cumulative){selected=i;sampled=true;}
    }
    excluded.add(active[selected]);
    laneHistory[lane].add(active[selected]);
    traces.push({width,inputWidth,lane,pass,m,marked:k,active:n,selectedProbability:a[selected]**2,excluded:excluded.size});
   }
  }
  pool.sort((a,b)=>(mass.get(b)||0)-(mass.get(a)||0)||b.score-a.score);
  const total=[...mass.values()].reduce((a,b)=>a+b,0);
  for(const x of pool)votes.set(x,(mass.get(x)||0)/total);
  pool=pool.slice(0,Math.min(width,pool.length));
 }
 const winner=pool[0];
 const finalProbability=votes.get(winner);
 const boundary=Object.freeze({roadWidth:winner.candidate.roadWidth,shoulderWidth:winner.candidate.shoulderWidth,worldSeed,coordinateSpace:'route-global-metres'});
 return Object.freeze({...winner.candidate,
  worldSeed,seedNumber,boundary,
  score:winner.score,checks:winner.constraints,
  amplification:{mode:'classical-amplitude-simulation',funnel:[64,32,16,8,1],lanes:4,probability:finalProbability,traces},
  evaluated:choices.length,accepted:ranked.length,
  rejected:choices.length-ranked.length,
  topK:ranked.slice(0,3).map(x=>({score:x.score,relief:x.candidate.relief,shoulderWidth:x.candidate.shoulderWidth,fogDensity:x.candidate.fogDensity})),
  oracleIds:winner.constraints.map(x=>x.id),
  scope:'DETERMINISTIC JOINT QCDS ORACLE SELECTION'
 });
}
