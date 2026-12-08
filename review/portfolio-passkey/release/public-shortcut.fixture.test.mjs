// Local-only smoke test of the built public site, using the configured browser preference.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=await import(process.env.PORTFOLIO_PLAYWRIGHT||'playwright');
const root=resolve(process.env.PORTFOLIO_PUBLIC_BUILD||'build');
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/private/'){
   res.writeHead(401,{'Content-Type':'text/html'}).end('<h1>Sign in required</h1>');return;
  }
  const name=url.pathname==='/'?'index.html':url.pathname.slice(1), path=resolve(root,name);
  if(!path.startsWith(root+'/')){res.writeHead(404).end();return;}
  const type=name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.html')?'text/html':'application/octet-stream';
  res.writeHead(200,{'Content-Type':type}).end(await readFile(path));
 }catch{res.writeHead(404).end();}
});
let browser;
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.PORTFOLIO_CHROMIUM||undefined});
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await page.goto(origin+'/');
 const h=page.getByRole('heading',{name:'Clinston Antony'});
 assert.equal(await h.locator('[data-tap-letter]').count(),14);
 const tap=async indices=>{for(const i of indices)await h.locator('[data-tap-letter="'+i+'"]').tap();};
 await tap([0,4,10,12]);assert.equal(page.url(),origin+'/');
 await tap([0,4,9,12]);await page.getByRole('heading',{name:'Sign in required'}).waitFor();
 await page.goto(origin+'/');
 await page.evaluate(()=>localStorage.setItem('portfolio-tap-shortcut-v1','[1,2,3,4]'));
 await page.reload();
 await tap([0,4,9,12]);assert.equal(page.url(),origin+'/');
 await tap([1,2,3,4]);await page.getByRole('heading',{name:'Sign in required'}).waitFor();
 console.log('Mobile taps: wrong sequence stayed public, default and saved sequence opened the gated route.');
}finally{
 await browser?.close();
 if(server.listening)await new Promise(resolve=>server.close(resolve));
}
