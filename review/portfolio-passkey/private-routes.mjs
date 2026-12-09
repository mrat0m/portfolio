// Compose this handler with the existing public worker. Return null for every non-private route.
export function privatePortfolioRoutes({passkey, privateAssets, trackerRecords, origin='https://clinston.astropoint.co.uk',enrollmentOnly=false,allowEnrollment=true,shortcut=null}){
 const home='/private/', records=home+'records';
 const secureHeaders={
  'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
 };
 const resource=(body,type,status=200)=>new Response(body,{status,headers:{...secureHeaders,'Content-Type':type}});
 const json=(v,status=200)=>resource(JSON.stringify(v),'application/json; charset=utf-8',status);
 const rejected=()=>json({error:'Not found'},404);
 // A fixed whitelist prevents public access to the tracker scripts as well as its records.
 const assets = new Map([
  [home+'sign-in.js',['signInScript','application/javascript; charset=utf-8',false]],
  [home+'browser.mjs',['passkeyBrowser','application/javascript; charset=utf-8',false]],
  [home+'app.js',['trackerScript','application/javascript; charset=utf-8',true]],
  [home+'style.css',['trackerStyle','text/css; charset=utf-8',true]],
  [home+'shortcut-settings.mjs',['shortcutSettings','application/javascript; charset=utf-8',true]],
 ]);
 async function body(req,limit=16*1024){
  if((req.headers.get('content-type')||'').split(';')[0]!=='application/json'||!req.body)throw Error('JSON required');
  const reader=req.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
  let total=0,out='';
  while(true){
   const {done,value}=await reader.read();if(done)break;
   total+=value.byteLength;
   if(total>limit){await reader.cancel();throw Error('Request is too large');}
   out+=decoder.decode(value,{stream:true});
  }
  const v=JSON.parse(out+decoder.decode());
  if(!v||Array.isArray(v)||typeof v!=='object')throw Error('Expected a record');
  return v;
 }
 return async req=>{
  const url=new URL(req.url), p=url.pathname;
  if(p!=='/private'&&!p.startsWith(home))return null;
  if(url.origin!==origin||url.search)return rejected();
  // An operator can allow device setup without serving the private dashboard or touching its old bookmark.
  if(p.startsWith(home+'auth/enroll/')&&!allowEnrollment)return rejected();
  if(p.startsWith(home+'auth/'))return passkey.handle(req);
  if(p===home+'shortcut/check'||p===home+'shortcut/settings'){
   if(enrollmentOnly||!shortcut)return rejected();
   if(req.method!=='POST'||req.headers.get('Origin')!==origin)return json({error:'Not allowed'},403);
   const setting=p.endsWith('/settings');
   // Only a signed-in passkey session can change the digest. A match never creates or returns a session.
   if(setting&&!await passkey.identity(req))return json({error:'Sign in first'},401);
   let input;try{input=await body(req,128);}catch{return json({error:'Invalid request'},400);}
   try{
    const result=await (setting?shortcut.replace(req,input.pattern):shortcut.matches(req,input.pattern));
    if(result==='limited')return json({error:'Try again later'},429);
    if(result!==true)return json({error:setting?'Choose four letters':'Shortcut not matched'},setting?400:403);
    return json({ok:true});
   }catch{return json({error:'Shortcut unavailable'},503);}
  }
  if(p==='/private'){
   if(!['GET','HEAD'].includes(req.method))return json({error:'Not allowed'},405);
   return new Response(null,{status:enrollmentOnly?302:308,headers:{...secureHeaders,Location:enrollmentOnly?'https://astropoint.co.uk/manage/job-search':home}});
  }
  if(p===records){
   if(enrollmentOnly)return rejected();
   if(!['GET','POST','PUT','DELETE'].includes(req.method))return json({error:'Not allowed'},405);
   if(req.method!=='GET'&&req.headers.get('Origin')!==origin)return json({error:'Not allowed'},403);
   const user=await passkey.identity(req);
   if(!user)return json({error:'Sign in first'},401);
   let document=null;
   if(req.method!=='GET'){try{document=await body(req);}catch{return json({error:'Invalid request'},400);}}
   try{
    // Pass an allowlisted action and the server-verified owner to the narrow record adapter, never a browser identity.
    const result=await trackerRecords(req.method,user.ownerHandle,document);
    if(!result||![200,201,400,403,404,409,500,503].includes(result.status))return json({error:'Tracker unavailable'},503);
    return json(result.data,result.status);
   }catch{return json({error:'Tracker unavailable'},503);}
  }
  if(!['GET','HEAD'].includes(req.method))return json({error:'Not allowed'},405);
  if(p===home){
   const user=await passkey.identity(req);
   const shell=user?(enrollmentOnly?privateAssets.verifiedHTML:privateAssets.trackerHTML):(!allowEnrollment&&privateAssets.fullSignInHTML?privateAssets.fullSignInHTML:privateAssets.signInHTML);
   if(typeof shell!=='string')return json({error:'Private workspace unavailable'},503);
   return resource(req.method==='HEAD'?null:shell,'text/html; charset=utf-8');
  }
  const a=assets.get(p);
  if(!a)return rejected();
  const [key,type,protectedAsset]=a;
  if(protectedAsset&&enrollmentOnly)return rejected();
  if(protectedAsset&&!await passkey.identity(req))return json({error:'Sign in first'},401);
  const asset=privateAssets[key];
  if(typeof asset!=='string')return rejected();
  return resource(req.method==='HEAD'?null:asset,type);
 };
}
