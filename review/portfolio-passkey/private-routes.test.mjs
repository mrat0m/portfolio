import assert from 'node:assert/strict';
import { privatePortfolioRoutes } from './private-routes.mjs';
const origin='https://clinston-portfolio.astropoint.co.uk';
let calls=[];
const passkey={
 async identity(req){return req.headers.get('cookie')==='session-fixture'?{ownerHandle:'fixed-owner'}:null;},
 async handle(){return new Response('auth endpoint');},
};
const privateAssets={signInHTML:'sign in first',trackerHTML:'private dashboard',trackerScript:'owner JS',trackerStyle:'owner CSS'};
const handler=privatePortfolioRoutes({passkey,privateAssets,async trackerRecords(...args){calls.push(args);return {status:200,data:{ok:true}};}});
const request=(path,opts={})=>new Request(origin+path,opts);
assert.equal(await handler(request('/about')),null);
assert.equal((await handler(request('/private'))).headers.get('location'),'/private/');
assert.equal(await (await handler(request('/private/'))).text(),'sign in first');
assert.equal((await handler(request('/private/app.js'))).status,401);
assert.equal((await handler(request('/private/records'))).status,401);
assert.equal(calls.length,0);
const get={headers:{cookie:'session-fixture'}};
assert.equal(await (await handler(request('/private/',get))).text(),'private dashboard');
assert.equal(await (await handler(request('/private/app.js',get))).text(),'owner JS');
assert.equal((await handler(new Request('https://example.test/private/records',get))).status,404);
assert.equal((await handler(request('/private/records?other=1',get))).status,404);
assert.equal((await handler(request('/private/does-not-exist',get))).status,404);
const wrongOrigin={method:'POST',headers:{...get.headers,origin:'https://example.test','content-type':'application/json'},body:'{}'};
assert.equal((await handler(request('/private/records',wrongOrigin))).status,403);
const write={...wrongOrigin,headers:{...wrongOrigin.headers,origin},body:'{"company":"Example"}'};
assert.equal((await handler(request('/private/records',write))).status,200);
assert.deepEqual(calls,[['POST','fixed-owner',{company:'Example'}]]);
assert.equal((await handler(request('/private/records',{...write,body:JSON.stringify({notes:'x'.repeat(17000)})}))).status,400);
assert.equal(calls.length,1);
assert.match((await handler(request('/private/records',get))).headers.get('cache-control'),/no-store/);
console.log('Passed private routes: public pages unchanged, signed-out assets and records denied, wrong origin denied, authenticated scope enforced.');
