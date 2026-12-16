import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import next from 'next';
import {readAccessDigest,betaGate} from './beta-access.mjs';

// Fail closed before listening or initializing Next.
const digest = readAccessDigest(process.env.STUDIO_ATLAS_BETA_ACCESS_SHA256);
delete process.env.STUDIO_ATLAS_BETA_ACCESS_SHA256;
const port = Number(process.env.PORT ?? 3189);
const hostname = process.env.STUDIO_ATLAS_BETA_HOST ?? '127.0.0.1';
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT non valida.');
if (!['127.0.0.1','0.0.0.0'].includes(hostname)) throw new Error('Host non ammesso.');
if (hostname === '0.0.0.0' && process.env.RENDER !== 'true') throw new Error('Ascolto esterno consentito solo nel profilo Render.');
if (spawnSync('python3',['--version'],{stdio:'ignore'}).status !== 0) throw new Error('Python 3 non disponibile.');
const origin = hostname === '0.0.0.0' ? process.env.RENDER_EXTERNAL_URL : `http://127.0.0.1:${port}`;
if (!origin || (hostname === '0.0.0.0' && !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin))) throw new Error('URL HTTPS Render non verificato.');
const app = next({dev:false,hostname,port});
await app.prepare();
const server = createServer(betaGate(digest,app.getRequestHandler(),origin));
server.on('upgrade',(_req,socket)=>socket.destroy());
server.listen(port,hostname,()=>console.log('Studio Atlas Beta: avvio protetto.'));
