import { createServer } from 'node:https';
import { readFileSync, existsSync, appendFileSync } from 'node:fs';
import next from 'next';
const app=next({dev:false,hostname:'access.lf3c3.test',port:8444});
await app.prepare();
const handler=app.getRequestHandler();
const server=createServer({key:readFileSync(process.env.LF3C3_KEY),cert:readFileSync(process.env.LF3C3_CERT)},async(req,res)=>{
  const backchannel=req.url?.split('?')[0]==='/auth/oidc/backchannel-logout';
  if(backchannel){res.once('finish',()=>appendFileSync(process.env.LF3C3_RECEIPT,`HTTP ${res.statusCode}\n`));if(existsSync(process.env.LF3C3_FAULT)){res.writeHead(503,{'Cache-Control':'no-store'});res.end();return;}}
  try{await handler(req,res);}catch{if(!res.headersSent)res.writeHead(500);res.end();}
});
server.listen(8444,'127.0.0.1');
