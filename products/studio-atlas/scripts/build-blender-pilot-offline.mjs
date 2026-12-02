import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {resolve,join} from "node:path";
const require=createRequire(import.meta.url);
const studio=resolve(import.meta.dirname,"..");
const output=resolve(process.argv[2]);
const archive=readFileSync(process.argv[3]);
const hash=(v)=>createHash("sha256").update(v).digest("hex");
if(hash(archive)!=="2478fc2c5992d4ba8b20d743b7291a0f1dae41c8de53d500c0f78c120283d248")throw Error("R2 artifact mismatch");
const engine=readFileSync(require.resolve("three/build/three.min.js"));
const blob=createHash("sha1").update(Buffer.concat([Buffer.from("blob "+engine.length+"\0"),engine])).digest("hex");
if(blob!=="b14f47c0908bab15e890b468d53bb07db0be3a18")throw Error("Atlas engine drift");
const esbuild=require("esbuild");
const result=await esbuild.build({entryPoints:[join(studio,"scripts/blender-pilot-offline.tsx")],bundle:true,format:"iife",write:false,platform:"browser",target:"es2022",jsx:"automatic",define:{"process.env.NODE_ENV":JSON.stringify("production")},minify:true,legalComments:"inline"});
const app=result.outputFiles[0].text;
if(/<\/script/i.test(app))throw Error("Unsafe script delimiter");
const cspHash=createHash("sha256").update(app).digest("base64");
const css="*{box-sizing:border-box}body{margin:0;color:#14251e;background:#f4f7f3;font:16px/1.5 system-ui,sans-serif}main{max-width:880px;margin:auto;padding:16px}section{min-width:0}fieldset{min-width:0;border:1px solid #718477}button,input{max-width:100%;min-height:44px;font:inherit;margin:4px;padding:8px}button{border:1px solid #5b7969;border-radius:8px;background:white;color:#162d20}canvas{display:block;max-width:100%}p,output{overflow-wrap:anywhere}button:focus-visible,input:focus-visible{outline:3px solid #235f50}label{display:block;min-width:0}";
function html(embedded){
  return '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'sha256-'+cspHash+'\'; style-src \'unsafe-inline\'; connect-src \'none\'; img-src data: blob:; object-src \'none\'; base-uri \'none\'; form-action \'none\'"><title>Studio Atlas · Prova Blender</title><style>'+css+'</style></head><body><main><h1>Studio Atlas · laboratorio GLB</h1><p>Prova locale non pubblica, senza dati degli studenti.</p><div id="root"></div></main>'+(embedded?'<script type="application/json" id="pilot-archive">'+archive.toString("base64")+'</script>':'')+'<script>'+app+'</script></body></html>';
}
mkdirSync(output,{recursive:true});
writeFileSync(join(output,"atlas-integration-test.html"),html(false));
writeFileSync(join(output,"atlas-blender-mobile.html"),html(true));
writeFileSync(join(output,"build.json"),JSON.stringify({atlasBase:"9e92a741590ad9ee38abb78abf92e8d0274a6f0e",three:"0.128.0",engineGitBlob:blob,archiveSha256:hash(archive),mobileSha256:hash(html(true)),mobileBytes:Buffer.byteLength(html(true)),studentAuthorized:false,publishable:false},null,2));
