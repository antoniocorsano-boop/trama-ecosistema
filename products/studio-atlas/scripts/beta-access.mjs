import {createHash,timingSafeEqual} from 'node:crypto';

// A beta-only admission gate, not TRAMA Access or a publication authority.
// A random 32-byte invitation token is distributed outside the application.
export function readAccessDigest(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value) || /^0+$/.test(value)) {
    throw new Error('STUDIO_ATLAS_BETA_ACCESS_SHA256 assente o non valido: avvio negato.');
  }
  return Buffer.from(value,'hex');
}
export function isAdmitted(header,digest) {
  if (typeof header !== 'string' || header.length > 128 || !/^Basic [A-Za-z0-9+/]+={0,2}$/i.test(header)) return false;
  const encoded = header.slice(6);
  const decoded = Buffer.from(encoded,'base64');
  if (decoded.toString('base64') !== encoded) return false;
  const credential = decoded.toString('ascii');
  if (!/^beta:[A-Za-z0-9_-]{43}$/.test(credential) || !Buffer.from(credential,'ascii').equals(decoded)) return false;
  const token = credential.slice(5);
  const bytes = Buffer.from(token,'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== token) return false;
  return timingSafeEqual(createHash('sha256').update(bytes).digest(),digest);
}
export function protectResponse(res) {
  // Final headers are enforced even when Next supplies its own public cache policy.
  const writeHead = res.writeHead;
  res.writeHead = function(status, reasonOrHeaders, headers) {
    const reason = typeof reasonOrHeaders === 'string' ? reasonOrHeaders : undefined;
    const incoming = reason === undefined ? reasonOrHeaders : headers;
    if (Array.isArray(incoming)) {
      for(let i=0;i<incoming.length;i+=2) this.appendHeader(incoming[i],incoming[i+1]);
    } else if (incoming && typeof incoming === 'object') {
      for(const [key,value] of Object.entries(incoming)) this.setHeader(key,value);
    }
    this.setHeader('Cache-Control','private, no-store, max-age=0');
    this.setHeader('Referrer-Policy','no-referrer');
    this.setHeader('X-Content-Type-Options','nosniff');
    return reason === undefined ? writeHead.call(this,status) : writeHead.call(this,status,reason);
  };
}
export function betaGate(digest,handler,origin) {
  const canonical = new URL(origin);
  const admittedPosts = new Set(["/api/education-diagram", "/api/attivita/importa/zip"]);
  return async (req,res) => {
    protectResponse(res);
    // Reject duplicate Authorization headers; do not inspect or log any secret.
    const raw = req.rawHeaders;
    const count = raw.filter((v,i)=>i%2===0 && v.toLowerCase()==='authorization').length;
    if(count!==1 || !isAdmitted(req.headers.authorization,digest)) {
      res.writeHead(401,{'WWW-Authenticate':'Basic realm="Studio Atlas Beta", charset="UTF-8"','Content-Type':'text/plain; charset=utf-8'});
      res.end('Studio Atlas — accesso riservato alla sperimentazione.');
      return;
    }
    // Only the canonical host and same-origin local processing are admitted in the beta.
    const reject = (status) => {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({error:'Operazione non disponibile nella Beta 1.'}));};
    if(req.headers.host !== canonical.host) return reject(403);
    if(!['GET','HEAD'].includes(req.method)) {
      if(req.method !== 'POST' || !admittedPosts.has(req.url)) return reject(403);
      if(req.headers.origin !== canonical.origin || ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])) return reject(403);
    }
    delete req.headers.authorization;
    for(let i=raw.length-2;i>=0;i-=2) if(raw[i].toLowerCase()==='authorization') raw.splice(i,2);
    // The pilot has no trusted forwarded identity or upstream authorization.
    try { await handler(req,res); }
    catch { if(!res.headersSent) {res.writeHead(500,{'Content-Type':'text/plain; charset=utf-8'});res.end('Servizio temporaneamente non disponibile.');} else res.destroy(); }
  };
}
