import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { sha256Hex } from "./awc-evidence";

export const PILOT_ARCHIVE_SHA = "2478fc2c5992d4ba8b20d743b7291a0f1dae41c8de53d500c0f78c120283d248";
const FILE = "dal-campo-alla-tavola.glb";
const LIMIT = 2_000_000;
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

/** Only the exact R2 artifact is accepted. No arbitrary model or remote URI. */
export async function readBlenderPilot(archive: Uint8Array): Promise<Uint8Array> {
  check(archive.length >= 22 && archive.length <= LIMIT, "Dimensione archivio non valida");
  check(await sha256Hex(archive) === PILOT_ARCHIVE_SHA, "Archivio R2 non riconosciuto");
  const v = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const u16 = (p: number) => v.getUint16(p, true);
  const u32 = (p: number) => v.getUint32(p, true);
  const end = archive.length - 22;
  check(u32(end) === 0x06054b50 && u16(end+20) === 0 && u16(end+4) === 0 && u16(end+6) === 0, "Indice ZIP non valido");
  const count = u16(end+10), start = u32(end+16);
  check(count > 0 && count <= 64 && u16(end+8) === count && start+u32(end+12) === end, "Indice ZIP incoerente");
  let p = start;
  let found: Uint8Array | undefined;
  const decode = new TextDecoder("utf-8", {fatal:true});
  for (let i=0;i<count;i++) {
    check(p+46<=end && u32(p)===0x02014b50, "Indice ZIP interrotto");
    const flags=u16(p+8), method=u16(p+10), compressed=u32(p+20), size=u32(p+24);
    const nameSize=u16(p+28), extra=u16(p+30), comment=u16(p+32), local=u32(p+42);
    const next=p+46+nameSize+extra+comment;
    check(next<=end, "Nome ZIP fuori dai limiti");
    const name=decode.decode(archive.subarray(p+46,p+46+nameSize));
    if (name===FILE) {
      check(!found && [0,8,0x800,0x808].includes(flags) && [0,8].includes(method) && size>0 && size<=LIMIT && compressed>0 && compressed<=LIMIT, "Risorsa GLB non valida");
      check(local+30<=start && u32(local)===0x04034b50 && u16(local+6)===flags && u16(local+8)===method, "Intestazione GLB incoerente");
      const nl=u16(local+26), el=u16(local+28), begin=local+30+nl+el;
      check(begin+compressed<=start && decode.decode(archive.subarray(local+30,local+30+nl))===FILE, "Risorsa GLB fuori dai limiti");
      const bytes=new Uint8Array(archive.subarray(begin,begin+compressed));
      found=method===0?bytes:new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
      check(found.length===size,"Dimensione GLB incoerente");
    }
    p=next;
  }
  check(p===end && found,"GLB assente");
  validatePilotGlb(found);
  return found;
}

export function validatePilotGlb(bytes: Uint8Array) {
  check(bytes.length>=28 && bytes.length<=LIMIT,"Dimensione GLB non valida");
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u=(p:number)=>v.getUint32(p,true);
  check(u(0)===0x46546c67 && u(4)===2 && u(8)===bytes.length && u(16)===0x4e4f534a,"Formato GLB non valido");
  const n=u(12);
  check(n>0 && n%4===0 && 20+n+8<=bytes.length && u(24+n)===0x004e4942 && 28+n+u(20+n)===bytes.length,"Struttura GLB incoerente");
  const j=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(20,20+n)));
  check(j.asset?.version==="2.0" && j.meshes?.length===9 && j.buffers?.length===1 && j.buffers[0].byteLength<=u(20+n),"Modello pilota non conforme");
  check(!j.images?.length && !j.animations?.length && !j.skins?.length && !j.extensionsRequired?.length && !j.extensionsUsed?.length,"Risorse o estensioni non ammesse");
  const inspect=(x:unknown):void=>{
    if(x&&typeof x==="object") for(const [k,value] of Object.entries(x)){
      check(k!=="uri","Risorsa esterna non ammessa"); inspect(value);
    }
  };
  inspect(j);
  return j;
}

export type PilotDriver = {rotate:(delta:number)=>void; reset:()=>void; dispose:()=>void; metrics:()=>{meshes:number;triangles:number;drawCalls:number;pixelRatio:number;orbit:number}; benchmark:()=>Promise<{frames:number;medianMs:number;p95Ms:number}>};

export async function mountBlenderPilot(host:HTMLElement,bytes:Uint8Array,signal:AbortSignal):Promise<PilotDriver>{
  validatePilotGlb(bytes);
  const gltf=await new Promise<import("three/examples/jsm/loaders/GLTFLoader").GLTF>((resolve,reject)=>{
    new GLTFLoader().parse(new Uint8Array(bytes).buffer,"",resolve,reject);
  });
  const scene=new THREE.Scene();
  scene.add(gltf.scene);
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
  let meshes=0,triangles=0;
  gltf.scene.traverse(o=>{
    if(o instanceof THREE.Mesh){
      meshes++;
      geometries.add(o.geometry);
      for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);
      triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
    }
  });
  let renderer:THREE.WebGLRenderer|undefined,observer:ResizeObserver|undefined,disposed=false,orbit=0,frame=0,paintFrame=0,sequence=0;
  let cancelBenchmark:(()=>void)|undefined;
  const canvas=document.createElement("canvas");
  const dispose=()=>{
    if(disposed)return;disposed=true;observer?.disconnect();cancelAnimationFrame(frame);cancelAnimationFrame(paintFrame);cancelBenchmark?.();
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
    renderer?.dispose();renderer?.forceContextLoss();canvas.remove();
    signal.removeEventListener("abort",dispose);
  };
  try{
    check(!signal.aborted,"Prova annullata");
    check(meshes===9 && triangles>0 && triangles<=10000,"Bilancio geometrico non conforme");
    const context=canvas.getContext("webgl",{alpha:false,antialias:true,preserveDrawingBuffer:true,powerPreference:"low-power"});
    check(context,"WebGL non disponibile");
    renderer=new THREE.WebGLRenderer({canvas,context,alpha:false,antialias:true,preserveDrawingBuffer:true,powerPreference:"low-power"});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
    renderer.outputEncoding=THREE.sRGBEncoding;
    scene.background=new THREE.Color(0xe4ebe2);
    scene.add(new THREE.HemisphereLight(0xffffff,0x5b594b,1.8));
    const sun=new THREE.DirectionalLight(0xffffff,2);sun.position.set(6,12,8);scene.add(sun);
    const bounds=new THREE.Box3().setFromObject(gltf.scene),center=bounds.getCenter(new THREE.Vector3()),radius=bounds.getSize(new THREE.Vector3()).length();
    check(Number.isFinite(radius)&&radius>0,"Geometria non valida");
    const camera=new THREE.PerspectiveCamera(42,1,Math.max(radius/1000,0.01),radius*10);
    canvas.setAttribute("role","img");canvas.setAttribute("aria-label","Modello rurale tridimensionale");
    canvas.style.width="100%";canvas.style.height="100%";canvas.style.display="block";canvas.style.touchAction="none";
    host.appendChild(canvas);
    // Keep the pilot framebuffer available for exact image comparison.
    // Present interaction changes at a browser animation frame, not inside a pointer event.
    const paint=()=>{
      if(disposed||!renderer)return;
      camera.position.set(center.x+Math.sin(orbit+0.65)*radius*1.35,center.y+radius*0.8,center.z+Math.cos(orbit+0.65)*radius*1.35);
      camera.lookAt(center);
      camera.updateMatrixWorld(true);
      renderer.render(scene,camera);
      canvas.dataset.pilotFrame=JSON.stringify({
        sequence:++sequence,orbit,view:camera.matrixWorldInverse.toArray(),
        projection:camera.projectionMatrix.toArray(),
        width:canvas.width,height:canvas.height,
      });
    };
    const draw=()=>{
      if(disposed||paintFrame)return;
      paintFrame=requestAnimationFrame(()=>{paintFrame=0;paint();});
    };
    const resize=()=>{if(disposed||!renderer)return;const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();draw();};
    observer=new ResizeObserver(resize);observer.observe(host);resize();
    let pointer:number|null=null;
    const rotate=(delta:number)=>{if(disposed)return;orbit+=delta;draw();};
    canvas.addEventListener("pointerdown",e=>{pointer=e.clientX;canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener("pointermove",e=>{if(pointer!==null){const d=e.clientX-pointer;pointer=e.clientX;rotate(d*.004);}});
    for(const name of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(name,()=>{pointer=null;});
    canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();host.dispatchEvent(new Event("pilot-context-lost"));dispose();});
    signal.addEventListener("abort",dispose,{once:true});
    const benchmark=()=>new Promise<{frames:number;medianMs:number;p95Ms:number}>((resolve,reject)=>{
      if(disposed||cancelBenchmark){reject(new Error("Misura non disponibile"));return;}
      const samples:number[]=[];let last=0;
      cancelBenchmark=()=>reject(new Error("Misura interrotta"));
      const tick=(time:number)=>{
        if(disposed)return;
        if(last)samples.push(time-last);last=time;orbit+=.02;paint();
        if(samples.length<120){frame=requestAnimationFrame(tick);return;}
        cancelBenchmark=undefined;orbit=0;paint();samples.sort((a,b)=>a-b);
        resolve({frames:samples.length,medianMs:samples[59],p95Ms:samples[113]});
      };frame=requestAnimationFrame(tick);
    });
    return {rotate,reset:()=>{orbit=0;draw();},dispose,benchmark,metrics:()=>({meshes,triangles,drawCalls:renderer?.info.render.calls??0,pixelRatio:renderer?.getPixelRatio()??0,orbit})};
  }catch(e){dispose();throw e;}
}
