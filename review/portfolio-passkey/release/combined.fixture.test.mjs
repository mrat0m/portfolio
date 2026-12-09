// Two local Workers with separate databases. The browser signs in and writes only synthetic records.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {makeOwnerSetupBatch} from './operator-setup.mjs';
import {buildPortfolioWorker} from './build-worker.mjs';
import {runWebAuthnBrowserFixture} from '../staging/webauthn-browser-fixture.mjs';
assert.throws(()=>makeOwnerSetupBatch({ownerVerified:false}));
const {Miniflare}=await import(process.env.PORTFOLIO_MINIFLARE||'miniflare');
const {build}=await import(process.env.PORTFOLIO_ESBUILD||'esbuild');
const dir=await mkdtemp(join(process.cwd(),'.release-combined-'));
const origin='https://clinston.astropoint.co.uk';
const authPath=join(dir,'front.mjs'), astroPath=join(dir,'back.mjs');
const rpc=resolve(process.env.PORTFOLIO_RPC_REVIEW);
const dataSource=await readFile(resolve(process.env.PORTFOLIO_TRACKER_SOURCE),'utf8');
const owner=dataSource.match(/const trackerOwner = "([^"]+)"/)?.[1];
assert.ok(owner);
const ownerHandle=randomBytes(32).toString('base64url');
const shortcutKey=randomBytes(32).toString('base64url');
const bindToken=randomBytes(32).toString('base64url');
let mf;
async function seed(db,recover=false){
 const {code,batch}=makeOwnerSetupBatch({ownerVerified:true,recover,revocationConfirmed:recover});
 await db.batch(batch.map(q=>q.params?db.prepare(q.sql).bind(...q.params):db.prepare(q.sql)));
 return code;
}
try{
 await buildPortfolioWorker({publicArtifact:process.env.PORTFOLIO_PUBLIC_ARTIFACT,privateArtifact:process.env.PORTFOLIO_PRIVATE_ARTIFACT,output:authPath});
 await build({stdin:{contents:`export {PortfolioTrackerEntrypoint} from './portfolio-tracker-entrypoint.ts';export default{fetch(){return new Response(null,{status:404})}};`,resolveDir:rpc},bundle:true,format:'esm',outfile:astroPath,external:['cloudflare:workers']});
 const start=(only)=>new Miniflare({d1Persist:join(dir,'auth'),workers:[
  {name:'portfolio',modules:true,scriptPath:authPath,compatibilityDate:'2026-05-15',d1Databases:{PORTFOLIO_AUTH_DB:'auth-only'},
   ratelimits:{PORTFOLIO_EDGE_RATE:{simple:{limit:100,period:60}}},
   serviceBindings:only?{}:{PORTFOLIO_TRACKER:{name:'astro',entrypoint:'PortfolioTrackerEntrypoint'}},
   bindings:{PORTFOLIO_PRIVATE_ENABLED:'true',PORTFOLIO_OWNER_ENABLED:'true',PORTFOLIO_ENROLLMENT_ENABLED:'true',
    ...(only?{PORTFOLIO_ENROLLMENT_ONLY:'true'}:{}),PORTFOLIO_OWNER_HANDLE:ownerHandle,PORTFOLIO_SHORTCUT_KEY:shortcutKey,PORTFOLIO_TRACKER_RPC_TOKEN:bindToken}},
  {name:'astro',modules:true,scriptPath:astroPath,compatibilityDate:'2026-05-15',d1Databases:{DB:'fake-tracker'},
   bindings:{PORTFOLIO_TRACKER_RPC_ENABLED:'true',PORTFOLIO_TRACKER_OWNER_ID:owner,ADMIN_USER_IDS:owner,PORTFOLIO_TRACKER_RPC_TOKEN:bindToken}},
 ]});
 mf=start(true);
 const init=await mf.getD1Database('PORTFOLIO_AUTH_DB','portfolio');
 const schema=await readFile(new URL('../portfolio-passkey.sql',import.meta.url),'utf8');
 await init.batch(schema.replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>init.prepare(s)));
 const request=(...args)=>mf.dispatchFetch(...args);
 const shortcut=(mode,pattern,from=origin)=>request(origin+'/private/shortcut/'+mode,{method:'POST',headers:{Origin:from,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.90'},body:JSON.stringify({pattern})});
 assert.equal((await shortcut('check',[1,2,3,4])).status,404);
 assert.equal((await request(origin+'/private',{redirect:'manual'})).headers.get('Location'),'https://astropoint.co.uk/manage/job-search');
 for(const p of ['records','app.js','style.css','shortcut-settings.mjs'])assert.equal((await request(origin+'/private/'+p)).status,404);
 await runWebAuthnBrowserFixture({origin,dispatch:request,setupCode:await seed(init),expectedSignedOut:404,async afterSignIn(page){
  await page.getByRole('heading',{name:'Passkey verified'}).waitFor();
  assert.equal(await page.evaluate(async()=> (await fetch('/private/records')).status),404);
 }});
 await mf.dispose();
 mf=start(false);
 const back=await mf.getD1Database('DB','astro'), auth=await mf.getD1Database('PORTFOLIO_AUTH_DB','portfolio');
 await back.batch([
  back.prepare('CREATE TABLE managed_accounts(id TEXT PRIMARY KEY,status TEXT)'),
  back.prepare('CREATE TABLE private_job_applications(owner_id TEXT,id TEXT,company TEXT,title TEXT,country TEXT,city TEXT,source TEXT,applied_by TEXT,status TEXT,applied_date TEXT,next_date TEXT,listing_url TEXT,email_url TEXT,notes TEXT,updated_at TEXT,PRIMARY KEY(owner_id,id))'),
  back.prepare("INSERT INTO managed_accounts VALUES (?, 'active')").bind(owner),
 ]);
 const astro=await mf.getWorker('astro');
 assert.equal((await astro.fetch('https://astro.fixture/private/records')).status,404);
 assert.equal((await request(origin+'/private/app.js')).status,401);
 assert.equal((await request(origin+'/private/shortcut-settings.mjs')).status,401);
 assert.equal((await shortcut('settings',[1,2,3,4])).status,401);
 assert.equal((await shortcut('check',[1,2,3,4],'https://astropoint.co.uk')).status,403);
 await runWebAuthnBrowserFixture({origin,dispatch:request,setupCode:await seed(auth),async afterSignIn(page){
  await page.getByRole('heading',{name:'Job search dashboard'}).waitFor();
  await page.getByText('Tap shortcut',{exact:true}).click();
  for(const position of [2,3,4,5])await page.getByRole('button',{name:new RegExp('position '+position+'$')}).click();
  await page.getByRole('button',{name:'Save shortcut'}).click();
  await page.getByText('Shortcut updated.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio-tap-shortcut-v1')),null);
  const stored=await auth.prepare('SELECT tag FROM portfolio_shortcut WHERE singleton=1').first();
  assert.match(stored.tag,/^[A-Za-z0-9_-]{43}$/);
  assert.equal((await shortcut('check',[2,1,3,4])).status,403);
  const match=await shortcut('check',[1,2,3,4]);
  assert.equal(match.status,200);
  assert.deepEqual(match.headers.getSetCookie(),[]);
  assert.equal((await request(origin+'/private/records')).status,401);
  if(process.env.PORTFOLIO_DIRECT_PROMPT_TEST==='true'){
   // Log out, return Home, and complete an actual virtual passkey assertion from the correct tap sequence.
   await page.locator('#portfolio-logout').click();
   await page.getByRole('button',{name:'Sign in with passkey'}).waitFor();
   await page.goto(origin+'/');
   const heading=page.getByRole('heading',{name:'Clinston Antony'});
   await heading.waitFor();
   const seen=[];
   const track=response=>{if(response.url().startsWith(origin+'/private/auth/login/'))seen.push(new URL(response.url()).pathname);};
   page.on('response',track);
   const completed=page.waitForResponse(r=>r.url()===origin+'/private/auth/login/finish'&&r.status()===200);
   for(const i of [1,2,3,4])await heading.locator('button[data-tap-letter="'+i+'"]').click();
   await completed;
   await page.getByRole('heading',{name:'Job search dashboard'}).waitFor();
   assert.deepEqual(seen,['/private/auth/login/start','/private/auth/login/finish']);
   page.off('response',track);
   await page.getByText('Tap shortcut',{exact:true}).click();
  }
  await page.getByRole('button',{name:'Disable shortcut'}).click();
  await page.getByText('Shortcut disabled.',{exact:true}).waitFor();
  assert.equal((await shortcut('check',[1,2,3,4])).status,403);
  await page.getByRole('button',{name:'Add application'}).click();
  await page.getByLabel('Job title').fill('Synthetic Analyst');
  await page.getByLabel('Company').fill('Synthetic Example Ltd');
  await page.getByRole('button',{name:'Save application'}).click();
  await page.getByRole('heading',{name:'Synthetic Analyst'}).waitFor();
  const row=await back.prepare('SELECT company FROM private_job_applications WHERE owner_id=?').bind(owner).first();
  assert.equal(row.company,'Synthetic Example Ltd');
  // The record remains in the owner database while operator recovery invalidates this portfolio session.
  assert.throws(()=>makeOwnerSetupBatch({ownerVerified:true,recover:true}));
  const recovered=await seed(auth,true);
  assert.match(recovered,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(await page.evaluate(async()=> (await fetch('/private/records')).status),401);
  assert.equal((await back.prepare('SELECT COUNT(*) AS total FROM private_job_applications WHERE owner_id=?').bind(owner).first()).total,1);
 }});
 console.log('Full composed portfolio and named tracker worker: packaged UI, enrollment-only isolation, synthetic record write and sign-out passed.');
}finally{
 await mf?.dispose();
 await rm(dir,{recursive:true,force:true});
}
