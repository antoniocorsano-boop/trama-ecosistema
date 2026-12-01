import { generateKeyPairSync, sign } from 'node:crypto';
export const issuer = 'https://identity.example.test/realms/trama';
export const origin = 'https://access.example.test';
export const clientId = 'trama-access';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({format:'jwk'}), kid:'fixture-key', alg:'RS256', use:'sig' };
const encode = (value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url');
export function signFixtureJwt(claims:Record<string,unknown>, corrupt=false) {
  const payload = `${encode({alg:'RS256',typ:'JWT',kid:'fixture-key'})}.${encode(claims)}`;
  const signature = sign('RSA-SHA256', Buffer.from(payload), privateKey);
  if(corrupt) signature[0]^=1;
  return `${payload}.${signature.toString('base64url')}`;
}
export function provider(options: { claims?: Record<string,unknown>; corrupt?:boolean; metadata?:Record<string,unknown>; redirect?:boolean } = {}) {
  let nonce = ''; let calls = 0; let verifier = '';
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    if(url.endsWith('/.well-known/openid-configuration')) return Response.json({issuer,backchannel_logout_supported:true,backchannel_logout_session_supported:true,end_session_endpoint:issuer+'/logout',authorization_endpoint:issuer+'/auth',token_endpoint:issuer+'/token',jwks_uri:issuer+'/certs',response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none'],...options.metadata});
    if(url === issuer+'/certs') return Response.json({keys:[jwk]});
    if(url === issuer+'/token') {
      calls++; const body = new URLSearchParams(String(init?.body)); verifier = body.get('code_verifier')??'';
      if(options.redirect) return new Response(null,{status:302,headers:{Location:'https://unexpected.example.test/token'}});
      const now = Math.floor(Date.now()/1000);
      return Response.json({access_token:'synthetic-not-persisted',refresh_token:'synthetic-not-persisted',token_type:'Bearer',expires_in:60,id_token:signFixtureJwt({iss:issuer,sub:'synthetic-subject',sid:'synthetic-sid',aud:clientId,iat:now,exp:now+60,nonce,email:'pilot@example.test',email_verified:true,...options.claims},options.corrupt)});
    }
    throw new Error('unexpected network request');
  };
  return { fetchImpl, setNonce:(v:string)=>nonce=v, get calls(){return calls},get verifier(){return verifier} };
}
