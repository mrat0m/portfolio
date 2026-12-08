// Use the browser's own passkey dialog. This client handles public credential data, never fingerprints or device PINs.
const routes = Object.freeze({
 enroll:['enroll/start','enroll/finish'],
 login:['login/start','login/finish'],
});
async function post(step,body){
 const r=await fetch('/private/auth/'+step,{
  method:'POST',mode:'same-origin',credentials:'same-origin',cache:'no-store',
  headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
 });
 const result=await r.json();
 if(!r.ok)throw Error(result.error||'Passkey request failed');
 return result;
}
export async function runPortfolioPasskey(mode,setupCode){
 if(!Object.hasOwn(routes,mode))throw Error('Invalid passkey action');
 const enroll=mode==='enroll';
 const parse=enroll
  ? globalThis.PublicKeyCredential?.parseCreationOptionsFromJSON
  : globalThis.PublicKeyCredential?.parseRequestOptionsFromJSON;
 if(!navigator.credentials||typeof parse!=='function')throw Error('This browser does not support the required passkey controls. Try an updated browser.');
 const [start,finish]=routes[mode];
 const options=await post(start,enroll?{setupCode}:{});
 const publicKey=parse.call(globalThis.PublicKeyCredential,options);
 const credential=enroll?await navigator.credentials.create({publicKey}):await navigator.credentials.get({publicKey});
 if(!credential||typeof credential.toJSON!=='function')throw Error('No passkey was returned by this device.');
 return post(finish,credential.toJSON());
}
