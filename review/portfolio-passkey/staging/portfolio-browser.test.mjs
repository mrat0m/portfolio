// Browser smoke test for the exact public bundle running with the proposed response CSP.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {composePortfolioWorker} from './compose-portfolio-worker.mjs';
const artifact=process.env.PORTFOLIO_PUBLIC_ARTIFACT;
assert.ok(artifact,'Set PORTFOLIO_PUBLIC_ARTIFACT to the deployed Worker module');
const {chromium}=await import(process.env.PORTFOLIO_PLAYWRIGHT || 'playwright');
const {default:publicWorker}=await import(pathToFileURL(artifact));
const composed=composePortfolioWorker({publicWorker,assets:{}});
const canonical='https://clinston-portfolio.astropoint.co.uk';
const served=handler=>createServer(async(req,res)=>{
 try{
  const result=await handler.fetch(new Request(canonical+req.url,{method:req.method}),{});
  res.writeHead(result.status,Object.fromEntries(result.headers));
  res.end(Buffer.from(await result.arrayBuffer()));
 }catch{res.writeHead(500).end();}
});
let browser;
const old=served(publicWorker),next=served(composed);
try {
 for(const server of [old,next]) await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 browser=await chromium.launch({headless:true,
  executablePath:process.env.PORTFOLIO_CHROMIUM || undefined,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
 await page.addInitScript(()=>{
  window.portfolioCspFailures=[];
  document.addEventListener('securitypolicyviolation',e=>window.portfolioCspFailures.push(e.violatedDirective));
 });
 const result=async(server,path)=>{
  await page.goto('http://127.0.0.1:'+server.address().port+path);
  await page.waitForFunction(()=>Boolean(document.querySelector('#root')?.innerText.trim()));
  const body=await page.locator('#root').innerText();
  const csp=await page.evaluate(()=>window.portfolioCspFailures);
  return {body,csp};
 };
 for(const path of ['/','/about','/contact']){
  const before=await result(old,path),after=await result(next,path);
  assert.equal(after.body,before.body);
  assert.deepEqual(after.csp,[],path);
 }
 console.log('Mobile Chromium: Home, About and Contact render identically with no CSP violations.');
} finally {
 await browser?.close();
 for(const s of [old,next]) if(s.listening)await new Promise(resolve=>s.close(resolve));
}
