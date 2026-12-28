// Render both guide variants from each seek of the submitted scene. The
// white-material and signal retention rules follow the frozen R04 replay.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {gzipSync} from 'node:zlib';
import {startServer} from './runtime_tool/server.mjs';
import {sha256} from './runtime_tool/provenance.mjs';

const [sceneDir, output, count, driver, controlsFile] = process.argv.slice(2);
const frames = Number(count);
const controls = controlsFile ? JSON.parse(await fs.readFile(controlsFile, 'utf8')) : null;
const {chromium} = await import(pathToFileURL(driver).href);
const graphics = process.platform === 'darwin' ? ['--use-angle=metal']
  : process.platform === 'linux' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];

// Executed in the browser. Keep state across frames only for compression.
// Shading, view and geometry are read from the actual submitted objects.
function init() {
  const rt = window.__THREE_SCENE_RUNTIME__;
  if (rt.error) throw Error(rt.error);
  const renderer = rt.renderer;
  const {scene, camera, entities, duration} = rt.animation;
  const labels = new Map();
  for (const [role, object] of Object.entries(entities)) labels.set(object, [...(labels.get(object) ?? []), role]);
  const ids = new Map(), manifest = [], previous = new Map(), variants = new WeakMap();
  const semantic = /light|emiss|window|pane|sign|mark|symbol|stripe|line|label|warning|screen|display|ball|card|jersey|napkin|candle|bottle/i;
  const round = numbers => Array.from(numbers, v => Math.round(v * 1e6) / 1e6);
  const cameraVector = camera.position.clone(), view = camera.position.clone();
  const matrix = camera.matrixWorld.clone();
  function material(m) {
    return m ? {color:m.color?.getHexString(),emissiveLinear:m.emissive?.toArray(),
      emissiveIntensity:m.emissiveIntensity,opacity:m.opacity,visible:m.visible} : null;
  }
  function bySignal(node, m) {
    if ((m.emissive && m.emissive.r*m.emissive.r + m.emissive.g*m.emissive.g + m.emissive.b*m.emissive.b > 0) || m.emissiveMap || m.isShaderMaterial) return true;
    for (let p=node; p && p!==scene; p=p.parent) {
      if (semantic.test([p.name, m.name, ...labels.get(p) ?? []].join(' '))) return true;
    }
    return false;
  }
  function white(source) {
    let neutral=variants.get(source);
    if (!neutral) {
      neutral=source.clone();
      for (const key of Object.keys(neutral)) {
        if (neutral[key]?.isTexture && !['alphaMap','displacementMap'].includes(key)) neutral[key]=null;
      }
      if (source.map && (source.alphaTest>0 || source.transparent)) {
        neutral.map=source.map;
        neutral.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
            '#ifdef USE_MAP\n diffuseColor.a *= texture2D(map,vMapUv).a;\n#endif');
        };
      }
      neutral.vertexColors=false;
      neutral.color?.setRGB(.82,.82,.82);
      variants.set(source,neutral);
    }
    for (const key of ['alphaMap','displacementMap','displacementScale','displacementBias','opacity','transparent','alphaTest','visible'])
      neutral[key]=source[key];
    return neutral;
  }
  async function sample(frame, options, retain) {
    const t=frame/24;
    if (options===null) await rt.seek(t);
    else await rt.animation.seek(t,options);
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix?.();
    const state={camera:{matrix:round(camera.matrixWorld.elements),direction:round(camera.getWorldDirection(view).toArray()),
      position:round(camera.getWorldPosition(cameraVector).toArray()),projection:round(camera.projectionMatrix.elements)},present:[],changed:{}};
    scene.traverse(n=>{
      let id=ids.get(n);
      if (id===undefined) {
        id=ids.size;
        ids.set(n,id);
        if (n.geometry && !n.geometry.boundingBox) n.geometry.computeBoundingBox();
        const bbox=n.geometry?.boundingBox;
        manifest.push({id,parent:ids.get(n.parent)??null,name:n.name,roles:labels.get(n)||[],type:n.type,
          mesh:n.isMesh===true,geometry:n.geometry?.type,instanced:n.isInstancedMesh===true,instanceCount:n.isInstancedMesh?n.count:undefined,
          localBounds:bbox && !bbox.isEmpty() ? [round(bbox.min.toArray()),round(bbox.max.toArray())]:null});
      }
      const v={matrix:round(n.matrixWorld.elements),visible:n.visible,material:[n.material??[]].flat().map(material),
          lightIntensity:n.isLight?n.intensity:undefined};
      if (n.isInstancedMesh) {
        v.instances=Array.from({length:n.count},(_,i)=>{
          n.getMatrixAt(i,matrix);
          return round(matrix.premultiply(n.matrixWorld).elements);
        });
      }
      const text=JSON.stringify(v);
      state.present.push(id);
      if (!retain || previous.get(id)!==text) state.changed[id]=v;
      if (retain) previous.set(id,text);
    });
    function picture() {
      renderer.render(scene,camera);
      if (!renderer.info.render.calls || renderer.getContext().isContextLost()) throw Error('Blank or lost drawing buffer');
      if (renderer.domElement.width!==1280 || renderer.domElement.height!==720) throw Error('Unexpected drawing buffer size');
      return renderer.domElement.toDataURL('image/jpeg',.9).split(',')[1];
    }
    const texture=picture(), save=[];
    try {
      scene.traverse(n=>{
        if (!n.material) return;
        const original=n.material;
        const entries=[original].flat();
        if (entries.every(item=>bySignal(n,item))) return;
        save.push([n,original,n.instanceColor]);
        const replaced=entries.map(item=>bySignal(n,item) ? item : white(item));
        n.material=Array.isArray(original)?replaced:replaced[0];
        if (n.isInstancedMesh && entries.every((item,i)=>item!==replaced[i])) n.instanceColor=null;
      });
      return {state,texture,white:picture()};
    } finally {
      for (const [n, original, colors] of save) {
        n.material=original;
        if(n.isInstancedMesh) n.instanceColor=colors;
      }
    }
  }
  return {duration,manifest,sample};
}

function encode(name) {
  const child=spawn('ffmpeg',['-nostdin','-v','error','-n','-f','image2pipe','-framerate','24',
    '-vcodec','mjpeg','-i','pipe:0','-an','-c:v','libx264','-threads','2','-preset','veryfast','-crf','17',
    '-pix_fmt','yuv420p','-movflags','+faststart',path.join(output,name+'.mp4')],{stdio:['pipe','ignore','inherit']});
  child.stdin.on('error',()=>{});
  return {child,closed:once(child,'close')};
}

function optionsAt(frame) {
  if (!controls) return null;
  const commands=controls.events.filter(e=>Math.round(e.time*24)<=frame);
  if (!controls.plateMotor || !commands.length) return {commands};
  return {commands,plateMotor:controls.plateMotor.filter(x=>x.frame<=frame)};
}

async function capture(browser, origin) {
  const context=await browser.newContext({viewport:{width:1280,height:720},serviceWorkers:'block'});
  const failures=[];
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if (url.origin===origin || url.protocol==='data:' || url.protocol==='blob:') return route.continue();
    failures.push('Blocked external resource');
    return route.abort();
  });
  const page=await context.newPage();
  page.on('response',r=>{if(r.status()>=400) failures.push('HTTP '+r.status()+' '+new URL(r.url()).pathname);});
  page.on('pageerror',e=>failures.push(e.message));
  await page.goto(origin+'/runtime/index.html?module=/scene/animation.js');
  await page.waitForFunction(()=>window.__THREE_SCENE_RUNTIME__?.ready||window.__THREE_SCENE_RUNTIME__?.error,
    null,{timeout:60000});
  const handle=await page.evaluateHandle(init);
  const duration=await handle.evaluate(h=>h.duration);
  if (!Number.isFinite(duration) || Math.abs(duration-frames/24)>1/24) {
    throw Error('Candidate duration differs from the contracted clock: '+duration);
  }
  const pipes={white:encode('white'),texture:encode('texture')};
  const checkpoints=[0,Math.floor(frames/2),frames-1], seeds=new Map(), samples=[], seekChecks=[];
  async function at(f,retain) {
    let timer;
    try {
      return await Promise.race([
        handle.evaluate((h,args)=>h.sample(...args),[f,optionsAt(f),retain]),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Seek timeout at frame '+f)),30000);})
      ]);
    } finally {clearTimeout(timer);}
  }
  // Rebuild complete state at sample points from the first pass for
  // comparison with fresh, out-of-order seeks, including rendered pixels.
  const history={};
  function signature(state) {
    return sha256(Buffer.from(JSON.stringify([state.camera,state.present,state.present.map(i=>state.changed[i])])));
  }
  try {
    for (let f=0; f<frames; f++) {
      const data=await at(f,true);
      if (failures.length) throw Error(failures.join(', '));
      Object.assign(history,data.state.changed);
      const row={f,t:f/24,...data.state};
      for (const [name,pipe] of Object.entries(pipes)) {
        const bytes=Buffer.from(data[name],'base64');
        row[name+'SHA256']=sha256(bytes);
        await new Promise((resolve,reject)=>pipe.child.stdin.write(bytes,err=>err?reject(err):resolve()));
      }
      samples.push(row);
      if (checkpoints.includes(f)) seeds.set(f,signature({...row,changed:history}));
    }
    for (const pipe of Object.values(pipes)) pipe.child.stdin.end();
    for (const pipe of Object.values(pipes)) if ((await pipe.closed)[0]!==0) throw Error('H264 encoder failed');
    for (const f of [...checkpoints].reverse().concat(checkpoints)) {
      const d=await at(f,false);
      seekChecks.push({f,state:seeds.get(f)===signature(d.state),
        white:sha256(Buffer.from(d.white,'base64'))===samples[f].whiteSHA256,
        texture:sha256(Buffer.from(d.texture,'base64'))===samples[f].textureSHA256});
    }
    if (failures.length) throw Error(failures.join(', '));
    const manifest=await handle.evaluate(h=>h.manifest);
    const trace={fps:24,duration,controls,manifest,samples,seekChecks};
    await fs.writeFile(path.join(output,'trajectory.json.gz'),gzipSync(JSON.stringify(trace)),{flag:'wx'});
    const info=await page.evaluate(()=>{
      const gl=window.__THREE_SCENE_RUNTIME__.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
      return {webgl:gl.getParameter(gl.VERSION),gpu:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER)};
    });
    const summary={browser:browser.version(),...info,graphics,fps:24,frames,duration,nodes:manifest.length,seekChecks,
      exactSeek:seekChecks.every(s=>s.state&&s.white&&s.texture)};
    await fs.writeFile(path.join(output,'replay.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
  } finally {
    for (const {child} of Object.values(pipes)) if (child.exitCode===null) { child.stdin.destroy();child.kill(); }
  }
}

const host=await startServer({scene:sceneDir});
let browser;
try {
  browser=await chromium.launch({headless:true,args:graphics});
  await capture(browser,host.origin);
} finally {
  await browser?.close();
  await host.close();
}
