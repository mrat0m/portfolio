// Run against Cloudflare's local Worker runtime, D1 binding and rate-limit binding; no remote resources.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
const {Miniflare}=await import(process.env.PORTFOLIO_MINIFLARE || 'miniflare');
const {build}=await import(process.env.PORTFOLIO_ESBUILD || 'esbuild');
const dir=await mkdtemp(join(process.cwd(),'.portfolio-worker-'));
const scriptPath=join(dir,'worker.mjs');
const origin='https://clinston-portfolio.astropoint.co.uk';
const publicArtifact=process.env.PORTFOLIO_PUBLIC_ARTIFACT;
const code='BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const digest=createHash('sha256').update(code).digest('base64url');
let mf;
try {
 await build({entryPoints:[new URL('./runtime-fixture.mjs',import.meta.url).pathname],
  bundle:true,format:'esm',outfile:scriptPath,loader:{'.html':'text'},plugins:[{
   name:'fixture-browser-sources',setup(b){
    // Exact public artifact is optional for the portable fixture; staging verification supplies it.
    b.onResolve({filter:/^fixture-public-artifact$/},()=>publicArtifact ? {path:resolve(publicArtifact)} : {path:'fixture',namespace:'fixture-public'});
    b.onLoad({filter:/.*/,namespace:'fixture-public'},()=>({contents:`export default {fetch(){return new Response('Public fixture');}}`}));
    b.onResolve({filter:/^fixture-text:/},args=>({path:resolve(args.resolveDir,args.path.slice(13)),namespace:'fixture-text'}));
    b.onLoad({filter:/.*/,namespace:'fixture-text'},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}));
   },
  }]});
 const start=()=>new Miniflare({modules:true,scriptPath,compatibilityDate:'2026-05-15',
  d1Databases:{FIXTURE_DB:'portfolio-auth-fixture'},d1Persist:join(dir,'d1'),
  ratelimits:{FIXTURE_RATE:{simple:{limit:100,period:60}}}});
 mf=start();
 const db=await mf.getD1Database('FIXTURE_DB');
 const schema=await readFile(new URL('../portfolio-passkey.sql',import.meta.url),'utf8');
 await db.batch(schema.replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 await db.prepare('INSERT INTO portfolio_setup VALUES (?, ?)').bind(digest,Math.floor(Date.now()/1000)+180).run();
 const post=(path,data,client='192.0.2.10')=>mf.dispatchFetch(origin+'/private/auth/'+path,{
  method:'POST',headers:{Origin:origin,'CF-Connecting-IP':client,'Content-Type':'application/json'},body:JSON.stringify(data),
 });
 // Public content remains public, and signed-out sessions see no private records.
 const publicResponse=await mf.dispatchFetch(origin+'/');
 assert.equal(publicResponse.status,200);
 if(publicArtifact){
  assert.match(publicResponse.headers.get('Content-Security-Policy'),/script-src 'self'/);
  assert.match(await publicResponse.text(),/<title>Portfolio/);
  assert.equal((await mf.dispatchFetch(origin+'/resume.pdf')).status,410);
 }else assert.equal(await publicResponse.text(),'Public fixture');
 assert.equal((await mf.dispatchFetch(origin+'/private/records')).status,401);
 assert.match(await (await mf.dispatchFetch(origin+'/private/')).text(),/Sign in with passkey/);
 const attempts=await Promise.all([post('enroll/start',{setupCode:code}),post('enroll/start',{setupCode:code})]);
 assert.deepEqual(attempts.map(r=>r.status).sort(),[200,403]);
 const winner=attempts.find(r=>r.status===200);
 assert.match(winner.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
 const options=await winner.json();
 assert.equal(options.rp.id,'clinston-portfolio.astropoint.co.uk');
 assert.equal(options.authenticatorSelection.userVerification,'required');
 // A restart cannot bring a previously consumed setup code back.
 await mf.dispose();
 mf=start();
 assert.equal((await post('enroll/start',{setupCode:code})).status,403);
 if(process.env.PORTFOLIO_CHROMIUM){
  const database=await mf.getD1Database('FIXTURE_DB');
  const setupCode='CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
  const hash=createHash('sha256').update(setupCode).digest('base64url');
  await database.prepare('INSERT INTO portfolio_setup VALUES (?, ?)').bind(hash,Math.floor(Date.now()/1000)+180).run();
  const {runWebAuthnBrowserFixture}=await import('./webauthn-browser-fixture.mjs');
  await runWebAuthnBrowserFixture({origin,dispatch:(...args)=>mf.dispatchFetch(...args),setupCode});
 }
 // Parallel requests from separate fixture clients share the owner quota.
 const capped=await Promise.all(Array.from({length:24},(_,i)=>post('enroll/start',{},'192.0.2.'+(i+40))));
 assert.ok(capped.some(r=>r.status===429));
 assert.equal((await mf.dispatchFetch(origin+'/private/records')).status,401);
 console.log('Passed local workerd: public page, signed-out tracker, exact RP, concurrent setup redemption, cold restart and shared D1 rate limit.');
} finally {
 await mf?.dispose();
 await rm(dir,{recursive:true,force:true});
}
