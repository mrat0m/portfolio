// Local virtual authenticator. The browser creates and verifies cryptographic WebAuthn responses;
// requests at the canonical test origin are intercepted and never leave local workerd.
import assert from 'node:assert/strict';

export async function runWebAuthnBrowserFixture({origin,dispatch,setupCode,afterSignIn,expectedSignedOut=401}){
 const {chromium}=await import(process.env.PORTFOLIO_PLAYWRIGHT || 'playwright');
 const browser=await chromium.launch({headless:true,executablePath:process.env.PORTFOLIO_CHROMIUM || undefined});
 try{
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage();
  const cdp=await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',
   hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  // Deny all unmatched URLs; none of the local fixture cookies or setup material reaches production.
  await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  const errors=[];
  cdp.on('Fetch.requestPaused',async event=>{
   const {requestId,request}=event;
   try{
    if(new URL(request.url).origin!==origin){
     await cdp.send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});
     return;
    }
    const res=await dispatch(request.url,{method:request.method,
     headers:{...request.headers,'CF-Connecting-IP':'192.0.2.85'},body:request.postData});
    const responseHeaders=[...res.headers].map(([name,value])=>({name,value}));
    await cdp.send('Fetch.fulfillRequest',{requestId,responseCode:res.status,responseHeaders,
     body:Buffer.from(await res.arrayBuffer()).toString('base64')});
   }catch(e){
    errors.push(String(e));
    await cdp.send('Fetch.failRequest',{requestId,errorReason:'Failed'}).catch(()=>{});
   }
  });
  await page.goto(origin+'/private/');
  await page.getByText('Set up a passkey',{exact:true}).click();
  await page.getByLabel('One-time setup code').fill(setupCode);
  await page.getByRole('button',{name:'Set up passkey',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('portfolio-status').textContent.includes('Passkey saved'));
  assert.equal(await page.evaluate(async()=> (await fetch('/private/records')).status),expectedSignedOut);
  await page.getByRole('button',{name:'Sign in with passkey'}).click();
  if(afterSignIn) await afterSignIn(page);
  else{
   await page.getByText('Fixture tracker',{exact:true}).waitFor();
   assert.deepEqual(await page.evaluate(async()=> (await fetch('/private/records')).json()),{fixture:true});
  }
  const cookie=(await context.cookies(origin)).find(c=>c.name==='__Host-portfolio-session');
  assert.ok(cookie?.httpOnly&&cookie.secure&&cookie.sameSite==='Strict');
  if(await page.locator('#portfolio-logout').count()){
   await page.locator('#portfolio-logout').click();
   await page.getByRole('button',{name:'Sign in with passkey'}).waitFor();
  }else assert.equal(await page.evaluate(async()=> (await fetch('/private/auth/logout',{method:'POST'})).status),200);
  const signedOutStatus=await page.evaluate(async()=> (await fetch('/private/records')).status);
  assert.ok(signedOutStatus===401||signedOutStatus===404);
  assert.deepEqual(errors,[]);
  console.log('Local Chromium WebAuthn: enrollment, separate sign-in, private records and logout passed.');
 }finally{await browser.close();}
}
