// Compare a read-only copy of the exact deployed public artifact against the composed Worker.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {composePortfolioWorker} from './compose-portfolio-worker.mjs';
const path=process.env.PORTFOLIO_PUBLIC_ARTIFACT;
assert.ok(path,'Set PORTFOLIO_PUBLIC_ARTIFACT to a locally saved deployed Worker module');
const {default:publicWorker}=await import(pathToFileURL(path));
const worker=composePortfolioWorker({publicWorker,assets:{}});
const url='https://clinston-portfolio.astropoint.co.uk';
for (const route of ['/','/about','/contact','/portfolio-logo.png','/manifest.json','/resume.pdf']) {
 const req=new Request(url+route);
 const before=await publicWorker.fetch(req),after=await worker.fetch(req,{});
 assert.equal(after.status,before.status);
 assert.deepEqual(await after.arrayBuffer(),await before.arrayBuffer());
 if (before.headers.get('Content-Type')?.startsWith('text/html'))
  assert.match(after.headers.get('Content-Security-Policy'),/script-src 'self'/);
}
assert.equal((await worker.fetch(new Request(url+'/private/records'),{})).status,503);
assert.equal((await worker.fetch(new Request('https://review.example.com/private/records'),{})).status,404);
console.log('Exact public Worker artifact preserved; review/private entry fails closed without bindings.');
