// Portfolio-owned passkeys. This module has no Cloudflare Access dependency and issues no AstroPoint session.
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';

const origin = 'https://clinston-portfolio.astropoint.co.uk';
const rpID = 'clinston-portfolio.astropoint.co.uk';
const base = '/private/auth/';
const flowCookie = '__Host-portfolio-flow', sessionCookie = '__Host-portfolio-session';
const flowTTL = 120, sessionTTL = 900;
const opaque = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const credId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,1400}$/.test(value);
const encode = bytes => btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const decode = value => Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0));
const newToken = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const hash = async token => encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
const secureCookie = (key,value,age) => key+'='+value+'; Path=/; Max-Age='+age+'; HttpOnly; Secure; SameSite=Strict';
const readCookie = (req,key) => {
 const matches = (req.headers.get('Cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(key+'='));
 const value = matches.length === 1 ? matches[0].slice(key.length+1) : null;
 return opaque(value) ? value : null;
};
function response(body,status=200,cookies=[]){
 const headers = new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"});
 for(const cookie of cookies)headers.append('Set-Cookie',cookie);
 return new Response(JSON.stringify(body),{status,headers});
}
// Browser payloads are limited before decoding. All state-changing requests require the exact origin.
async function readJSON(req){
 if((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw Error('JSON only');
 if(!req.body)throw Error('Body required');
 const reader=req.body.getReader();
 const chunks=[];let size=0;
 while(true){
  const {done,value}=await reader.read();if(done)break;
  size+=value.byteLength;if(size>48*1024){await reader.cancel();throw Error('Body too large');}
  chunks.push(value);
 }
 const joined=new Uint8Array(size);
 for(let i=0,offset=0;i<chunks.length;offset+=chunks[i++].byteLength)joined.set(chunks[i],offset);
 const obj=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(joined));
 if(!obj||Array.isArray(obj)||typeof obj!=='object')throw Error('Object required');
 return obj;
}
const defaultVerifier = {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse};

// Inject only an exact-owner state check, transactional store and trusted rate limiter. If any is unavailable, fail closed.
export function portfolioPasskey({store, ownerHandle, ownerIsActive, allowRequest, authoriseSetup, verifier=defaultVerifier, now=()=>Math.floor(Date.now()/1000)}){
 if(!opaque(ownerHandle)||!store||typeof ownerIsActive!=='function'||typeof allowRequest!=='function'||typeof authoriseSetup!=='function')throw Error('Explicit owner and server guards required');
 const expected = challenge => ({expectedChallenge:challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true});

 async function identity(req){
  if(new URL(req.url).origin!==origin)return null;
  const token=readCookie(req,sessionCookie);
  if(!token)return null;
  try{
   if(await ownerIsActive()!==true)return null;
   return await store.findSession(await hash(token),now()) ? {ownerHandle} : null;
  }catch{return null;}
 }

 async function handle(req){
  const target=new URL(req.url);
  if(target.origin!==origin||target.search||!target.pathname.startsWith(base))return response({error:'Not found'},404);
  const operation=target.pathname.slice(base.length);
  if(!['enroll/start','enroll/finish','login/start','login/finish','logout'].includes(operation))return response({error:'Not found'},404);
  if(req.method!=='POST'||req.headers.get('Origin')!==origin)return response({error:'Not allowed'},403);
  if(operation==='logout'){
   try{
    const token=readCookie(req,sessionCookie);
    if(token)await store.revokeSession(await hash(token));
    return response({ok:true},200,[secureCookie(sessionCookie,'',0),secureCookie(flowCookie,'',0)]);
   }catch{return response({error:'Could not end the session'},503,[secureCookie(sessionCookie,'',0)]);}
  }

  try{
   if(await allowRequest(req,operation)!==true)return response({error:'Try again later'},429);
   if(await ownerIsActive()!==true)return response({error:'Sign-in unavailable'},403);
   const body=await readJSON(req);
   const enrolling=operation.startsWith('enroll/');
   const mode=enrolling?'enroll':'login';
   const time=now();
   if(operation.endsWith('/start')){
    const credentials=await store.listCredentials();
    const generation=enrolling?await store.generation():null;
    if(enrolling){
     // The setup code is minted through a trusted owner-only channel, never by this unauthenticated route.
     if(!Number.isSafeInteger(generation)||credentials.length>=3||!opaque(body.setupCode)||!await store.consumeSetup(await hash(body.setupCode),time))return response({error:'Setup unavailable'},403);
    }else if(!credentials.length)return response({error:'Sign-in unavailable'},403);
    const options=enrolling
     ? await verifier.generateRegistrationOptions({rpName:'Clinston Antony Private Tracker',rpID,userName:'Portfolio owner',userID:decode(ownerHandle),attestationType:'none',excludeCredentials:credentials.map(c=>({id:c.id})),authenticatorSelection:{residentKey:'required',userVerification:'required'}})
     : await verifier.generateAuthenticationOptions({rpID,userVerification:'required',allowCredentials:credentials.map(c=>({id:c.id}))});
    const secret=newToken();
    await store.putFlow(await hash(secret),mode,enrolling?generation+':'+options.challenge:options.challenge,time+flowTTL);
    return response(options,200,[secureCookie(flowCookie,secret,flowTTL)]);
   }

   const flow=readCookie(req,flowCookie);
   // Consume the challenge exactly once before checking the browser's signed response.
   // A setup flow is pinned to the generation it was issued under, even if recovery races issuance.
   const storedChallenge=flow&&await store.consumeFlow(await hash(flow),mode,time);
   const enrollment=enrolling&&storedChallenge? /^(\d+):([A-Za-z0-9_-]+)$/.exec(storedChallenge):null;
   const generation=enrollment?Number(enrollment[1]):null;
   const challenge=enrolling?enrollment?.[2]:storedChallenge;
   if(!challenge||!credId(body.id)||body.type!=='public-key')return response({error:'Passkey not accepted'},403);
   const clearFlow=secureCookie(flowCookie,'',0);
   if(enrolling){
    const result=await verifier.verifyRegistrationResponse({response:body,...expected(challenge)});
    const credential=result.registrationInfo?.credential;
    if(!result.verified||!credential||credential.id!==body.id||!await store.insertCredential(credential,3,generation))return response({error:'Passkey not accepted'},403,[clearFlow]);
    // Enrollment never creates a signed-in session. The new passkey must authenticate separately.
    return response({enrolled:true},200,[clearFlow]);
   }
   const stored=await store.findCredential(body.id);
   const suppliedHandle=body.response?.userHandle;
   if(!stored||(suppliedHandle!=null&&suppliedHandle!==ownerHandle))return response({error:'Passkey not accepted'},403,[clearFlow]);
   const result=await verifier.verifyAuthenticationResponse({response:body,credential:stored,...expected(challenge)});
   const counter=result.authenticationInfo?.newCounter;
   if(!result.verified||!Number.isSafeInteger(counter)||counter<0||await ownerIsActive()!==true)return response({error:'Passkey not accepted'},403,[clearFlow]);
   const token=newToken();
   // Protect the credential's counter and the new session in the same database transaction.
   if(!await store.createSession(stored.id,stored.counter,counter,await hash(token),now()+sessionTTL))return response({error:'Try signing in again'},403,[clearFlow]);
   return response({signedIn:true},200,[clearFlow,secureCookie(sessionCookie,token,sessionTTL)]);
  }catch{return response({error:'Passkey request could not be completed'},403);}
 }
 // A server-only helper accepts independently verified proof. Never route it directly from the public app.
 async function issueSetup(trustedProof){
  if(await authoriseSetup(trustedProof)!==true||await ownerIsActive()!==true)return null;
  const code=newToken();
  await store.replaceSetup(await hash(code),now()+180);
  return code;
 }
 return {handle,identity,issueSetup};
}
