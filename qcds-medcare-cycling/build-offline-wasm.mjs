/* © 2026 Patrik Sundblom. All Rights Reserved. */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const source=path.resolve(root,process.env.CYCLING_C_SOURCE || 'core.c');
const target=path.join(root,'core.wasm');
if(fs.existsSync(source)){
  const temp=target+'.tmp';
  try {
    const result=spawnSync(process.env.CYCLING_CC || 'clang',['--target=wasm32','-O2','-nostdlib','-Wl,--no-entry','-Wl,--export=qcds_chp','-Wl,--export=qcds_course_index','-Wl,--export=qcds_grade_percent','-Wl,--export=qcds_power_filter',source,'-o',temp],{stdio:'inherit'});
    if(result.error || result.status!==0) throw result.error || Error('C compilation failed');
    const mod=new WebAssembly.Module(fs.readFileSync(temp));
    const exports=new WebAssembly.Instance(mod).exports;
    for(const name of ['qcds_chp','qcds_course_index','qcds_grade_percent','qcds_power_filter']) if(typeof exports[name]!=='function') throw Error('Missing export '+name);
    if(!Number.isFinite(exports.qcds_chp(150,80,0))) throw Error('Invalid numeric kernel');
    fs.renameSync(temp,target);
    console.log('Rebuilt core.wasm from C');
  } finally {fs.rmSync(temp,{force:true});}
} else {
  console.warn('C source unavailable; retaining existing WASM, NOT a source rebuild: '+source);
}
process.chdir(path.dirname(root));
await import('./build-offline-wasm-legacy.mjs');
