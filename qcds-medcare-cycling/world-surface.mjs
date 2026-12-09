/* © 2026 Patrik Sundblom. All Rights Reserved.
 * Camera-independent materials derived from the same complete QCDS world oracle.
 */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=(value,fallback)=>value==null||!Number.isFinite(Number(value))?fallback:Number(value);
export function worldSurface(oracle){
 if(!oracle || !Array.isArray(oracle.sunDirection) || oracle.sunDirection.length!==3)throw Error('Missing joint world oracle');
 const direction=oracle.sunDirection;
 if(!direction.every(Number.isFinite))throw Error('Invalid sunlight vector');
 const length=Math.hypot(...direction);
 if(length<1e-8||!Number.isFinite(length))throw Error('Invalid sunlight magnitude');
 const sun=direction.map(v=>v/length);
 const wet=clamp(finite(oracle.roadWetness,0),0,1);
 const rough=clamp(finite(oracle.surfaceRoughness,.83),0,1);
 const shadow=clamp(finite(oracle.shadowStrength,0),0,1);
 // Diffuse overcast light softens solar shadows across all surface materials.
 const shadowRise=clamp((sun[1]+.08)/.18,0,1);
 // Ease the solar shadow envelope at both ends of twilight.
 const surfaceShadow=shadow*(1-.45*wet)*shadowRise*shadowRise*(3-2*shadowRise);
 const relief=clamp(finite(oracle.relief,0),0,60);
 const density=clamp(finite(oracle.forestDensity,0),0,1);
 const late=sun[1]<.6;
 // Low-angle sunlight travels through more atmosphere. Warm the direct
 // material response gradually without changing the world-space sun vector.
 // Direct warm sunlight fades below the horizon instead of tinting the landscape all night.
 const twilight=clamp((sun[1]+.18)/.18,0,1);
 // Smooth the twilight fade to avoid a visible slope change at the horizon.
 const twilightFade=twilight*twilight*(3-2*twilight);
 const horizonWarmth=(1-clamp(sun[1]/.45,0,1))*twilightFade;
 const warmTint=[1+.08*horizonWarmth,1-.025*horizonWarmth,1-.12*horizonWarmth];
 const roadDry=[.38,.36,.32],roadWet=[.19,.21,.23];
 // Coarse aggregate scatters more light than polished pavement. Keep the
 // dry tonal variation subtle so material transitions do not resemble paint.
 const aggregateTone=.94+.12*rough;
 for(let i=0;i<roadDry.length;i++)roadDry[i]*=aggregateTone;
 // Smooth the transition as water fills the surface pores; coarse asphalt
 // retains its dry appearance longer than smooth pavement.
 const saturation=wet*wet*(3-2*wet);
 // Rough aggregate retains less continuous water film at intermediate wetness.
 // Preserve identical dry and fully saturated endpoints for every surface.
 // Modulate the film with the eased saturation envelope so even coarse
 // pavement responds monotonically to increasing rain, with smooth endpoints.
 const film=clamp(saturation+(1-2*rough)*saturation*(1-saturation)*.35,0,1);
 const road=roadDry.map((v,i)=>v*(1-film)+roadWet[i]*film);
 // Expose a smoother material response as standing water covers aggregate.
 // Keep a roughness floor so wet pavement never behaves like a perfect mirror.
 // Blend toward a wet roughness floor without increasing already smooth surfaces.
 const wetRoughness=rough+(Math.min(rough,Math.max(.12,rough*.35))-rough)*film;
 // Cloud cover reduces the warm direct-light contribution during rainfall.
 // Retain the dry sunset palette and the existing night-time fade.
 const directTint=warmTint.map(v=>1+(v-1)*(1-.55*wet));
 // Rain darkens porous soil and bark more strongly than waxy foliage.
 // Porous ground darkens early in rainfall and approaches saturation gradually.
 const soilMoisture=wet*(2-wet);
 const terrain=[.29-relief*.0005,.37-relief*.0008,.23].map(v=>v*(1-.24*soilMoisture));
  // Exposed leaf surfaces retain a thin reflective film; the diffuse green
 // response darkens less than the red and blue channels in wet conditions.
 const leafFilm=wet*wet*(3-2*wet);
 const crowns=[.17+density*.035,.32+density*.08,.17].map((v,i)=>v*(1-leafFilm*(i===1?.06:.12)));
 // Bark absorbs rain rapidly while exposed foliage retains more of its colour.
 const barkMoisture=wet*(2-wet);
 const trunks=[.32,.245,.17].map(v=>v*(1-.28*barkMoisture));
 // Apply a subtle shared tint to keep adjacent landscape materials coherent.
 for(const material of [road,terrain,crowns,trunks]){
  for(let i=0;i<3;i++)material[i]=clamp(material[i]*directTint[i],0,1);
 }
 // Water shares the surrounding landscape's daylight and shadow palette.
 const daylight=clamp((sun[1]+.08)/.65,0,1);
 // Fresnel-like sky colour at low sun angles: keep the water palette continuous
 // as the sun crosses the horizon, without introducing camera-dependent state.
 const skyBlend=daylight*daylight*(3-2*daylight);
 // Overcast conditions reduce direct sunlight; solar shadows fade at night.
 // Use the same eased daylight envelope for reflected intensity and colour.
 const waterLight=(.62+.38*skyBlend*(1-.25*wet))*(1-.18*surfaceShadow*skyBlend);
 // At low light, reduce red/green reflection more than blue to suggest cool skylight.
 const waterNightTint=[1-.16*(1-skyBlend),1-.07*(1-skyBlend),1];
 const water=[.12,.32,.4].map((v,i)=>clamp(v*waterLight*(1+(directTint[i]-1)*.5)*waterNightTint[i],0,1));
 return Object.freeze({road,terrain,crowns,trunks,water,sun:[...sun],wetness:wet,roughness:wetRoughness,shadow:surfaceShadow,late});
}
