// Form actions stay local to the portfolio. A verified login refreshes the private page.
import { runPortfolioPasskey } from './browser.mjs';
const login=document.querySelector('#portfolio-login');
const setup=document.querySelector('#portfolio-setup');
const status=document.querySelector('#portfolio-status');
let pending=false;
async function submit(mode,code){
 if(pending)return;
 pending=true;login.disabled=true;status.textContent='Waiting for your device…';
 try{
  const result=await runPortfolioPasskey(mode,code);
  if(result.signedIn){location.replace('/private/');return;}
  status.textContent='Passkey saved. Choose Sign in with passkey to open your tracker.';
 }catch(error){
  status.textContent=error.name==='NotAllowedError'?'Passkey check cancelled. You can try again.':error.message;
 }finally{pending=false;login.disabled=false;}
}
login.addEventListener('click',()=>submit('login'));
setup?.addEventListener('submit',event=>{
 event.preventDefault();const code=setup.elements.setupCode.value.trim();setup.reset();
 if(code)submit('enroll',code);
});
