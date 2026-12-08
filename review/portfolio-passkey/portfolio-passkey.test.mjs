import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { generateAuthenticationOptions, generateRegistrationOptions } from '@simplewebauthn/server';
import { portfolioPasskey } from './portfolio-passkey.mjs';
import { portfolioPasskeyStore } from './portfolio-passkey-store.mjs';

// Exercise the same SQL against a private in-memory database; no live service or records are involved.
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./portfolio-passkey.sql',import.meta.url),'utf8'));
function statement(query,args=[]){
 const stmt=sql.prepare(query);
 return {bind(...args){return statement(query,args);},run(){return {meta:{changes:stmt.run(...args).changes}};},first(){return stmt.get(...args)??null;},all(){return {results:stmt.all(...args)};}};
}
const db={prepare:statement,async batch(jobs){
 sql.exec('BEGIN IMMEDIATE');try{const result=jobs.map(job=>job.run());sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}
}};
const store=portfolioPasskeyStore(db);
const origin='https://clinston-portfolio.astropoint.co.uk';
const ownerHandle='A'.repeat(43), id='sample_passkey_id';
let now=1_000, live=true, allowed=true, counter=0;
const ownerProof={};
const core={
 store,ownerHandle,ownerIsActive:async()=>live,allowRequest:async()=>allowed,authoriseSetup:async p=>p===ownerProof,now:()=>now
};
// The real library creates challenges. Synthetic verification isolates policy and SQL; it is not browser proof.
const app=portfolioPasskey({...core,verifier:{
 generateAuthenticationOptions,generateRegistrationOptions,
 async verifyRegistrationResponse(o){
  assert.equal(o.expectedOrigin,origin);assert.equal(o.expectedRPID,new URL(origin).hostname);assert.equal(o.requireUserVerification,true);
  return {verified:o.response.response.challenge===o.expectedChallenge,registrationInfo:{credential:{id,publicKey:Uint8Array.of(4,5),counter:0}}};
 },
 async verifyAuthenticationResponse(o){
  assert.equal(o.expectedOrigin,origin);assert.equal(o.expectedRPID,new URL(origin).hostname);assert.equal(o.requireUserVerification,true);
  return {verified:o.response.response.challenge===o.expectedChallenge,authenticationInfo:{newCounter:++counter}};
 }
}});
const call=(path,body={},cookie='',from=origin,to=origin)=>app.handle(new Request(to+'/private/auth/'+path,{method:'POST',headers:{Origin:from,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}));
const sessionRequest=(cookie,to=origin)=>new Request(to+'/private/',{headers:{Cookie:cookie}});
const cookie=(r,name)=>r.headers.getSetCookie().find(c=>c.startsWith(name+'='))?.split(';')[0];
const flowCookie='__Host-portfolio-flow', sessionCookie='__Host-portfolio-session';
assert.equal(await app.issueSetup({}),null);
assert.equal((await call('login/start')).status,403);
assert.equal((await call('enroll/start',{},'','https://astropoint.co.uk')).status,403);
assert.equal((await call('enroll/start',{},'','https://example.test','https://example.test')).status,404);
allowed=false;assert.equal((await call('login/start')).status,429);allowed=true;
const code=await app.issueSetup(ownerProof);
let start=await call('enroll/start',{setupCode:code});
assert.equal(start.status,200);
const enrollOptions=await start.json();
assert.equal(enrollOptions.rp.id,new URL(origin).hostname);
assert.equal(enrollOptions.authenticatorSelection.userVerification,'required');
assert.equal((await call('enroll/start',{setupCode:code})).status,403);
let flow=cookie(start,flowCookie);
const registered=await call('enroll/finish',{id,type:'public-key',response:{challenge:enrollOptions.challenge}},flow);
assert.equal(registered.status,200);assert.equal(cookie(registered,sessionCookie),undefined);
assert.equal((await call('enroll/finish',{id,type:'public-key',response:{challenge:enrollOptions.challenge}},flow)).status,403);
start=await call('login/start');flow=cookie(start,flowCookie);let challenge=(await start.json()).challenge;
assert.equal((await call('login/finish',{id,type:'public-key',response:{challenge,userHandle:'different'}},flow)).status,403);
assert.equal((await call('login/finish',{id,type:'public-key',response:{challenge}},flow)).status,403);
start=await call('login/start');flow=cookie(start,flowCookie);challenge=(await start.json()).challenge;
const badResponse=await portfolioPasskey(core).handle(new Request(origin+'/private/auth/login/finish',{method:'POST',headers:{Origin:origin,Cookie:flow,'Content-Type':'application/json'},body:JSON.stringify({id,type:'public-key',response:{challenge,userHandle:ownerHandle}})}));
assert.equal(badResponse.status,403);
start=await call('login/start');flow=cookie(start,flowCookie);challenge=(await start.json()).challenge;
const logged=await call('login/finish',{id,type:'public-key',response:{challenge,userHandle:ownerHandle}},flow);
assert.deepEqual(await logged.json(),{signedIn:true});
assert.match(logged.headers.getSetCookie().find(s=>s.startsWith(sessionCookie)),/HttpOnly; Secure; SameSite=Strict/);
const access=cookie(logged,sessionCookie);
assert.deepEqual(await app.identity(sessionRequest(access)),{ownerHandle});
assert.equal(await app.identity(sessionRequest(access,'https://astropoint.co.uk')),null);
assert.equal(await app.identity(sessionRequest(access+'; '+access)),null);
live=false;assert.equal(await app.identity(sessionRequest(access)),null);live=true;
assert.equal(await store.createSession(id,0,2,'not-issued',now+100),false);
await store.revokeCredential(id);
assert.equal(await app.identity(sessionRequest(access)),null);
assert.equal((await call('login/start')).status,403);
const late=await app.issueSetup(ownerProof);now+=181;
assert.equal((await call('enroll/start',{setupCode:late})).status,403);
console.log('Passed direct-portfolio passkey: exact origin, one-use challenges, enrollment, real library rejection, session isolation, revocation, expiry and rate limiting.');
