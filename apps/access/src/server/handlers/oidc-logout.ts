import type { AccessRuntime } from '../runtime.ts';
const MAX_BYTES=16384;
let inFlight=0;
const rejected=()=>new Response(null,{status:400,headers:{'Cache-Control':'no-store'}});
async function boundedBody(request:Request):Promise<string>{
 const reader=request.body?.getReader();if(!reader)throw new Error('INVALID_REQUEST');
 const decoder=new TextDecoder('utf-8',{fatal:true});let size=0;let result='';
 let timer:ReturnType<typeof setTimeout>|undefined;
 const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('INVALID_REQUEST')),3000);});
 try{
  while(true){const {done,value}=await Promise.race([reader.read(),deadline]);if(done)break;size+=value.byteLength;if(size>MAX_BYTES)throw new Error('INVALID_REQUEST');result+=decoder.decode(value,{stream:true});}
  return result+decoder.decode();
 }catch(error){void reader.cancel().catch(()=>{});throw error;}finally{if(timer)clearTimeout(timer);reader.releaseLock();}
}
// Server-to-server endpoint: authentication is by verified signed logout token, not browser Origin or cookie.
export async function handleOidcBackchannelLogout(request:Request,runtime:AccessRuntime):Promise<Response>{
 if(runtime.config.providerKind!=='oidc'||!runtime.oidc?.verifyLogout||!runtime.oidc.revokeProviderSession)return new Response(null,{status:404});
 if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()!=='application/x-www-form-urlencoded'||inFlight>=8)return rejected();
 const length=request.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))return rejected();
 inFlight++;
 try{
  const body=new URLSearchParams(await boundedBody(request));
  const values=body.getAll('logout_token');if(values.length!==1||!values[0]||values[0].length>8192)return rejected();
  const verified=await runtime.oidc.verifyLogout(values[0]);
  await runtime.oidc.revokeProviderSession(verified);
  return new Response(null,{status:200,headers:{'Cache-Control':'no-store'}});
 }catch{return rejected();}finally{inFlight--;}
}
