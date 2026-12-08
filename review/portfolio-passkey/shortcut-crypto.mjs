// Only a keyed digest is persisted. A short tap sequence is not an authentication factor.
const encode64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const opaque=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
const bits=new TextEncoder();
export function isShortcutPattern(p){return Array.isArray(p)&&p.length===4&&p.every(x=>Number.isInteger(x)&&x>=0&&x<14);}
export function createShortcutVerifier({secret,db,allow}){
 if(!opaque(secret)||!db||typeof allow!=='function')return null;
 const raw=decode64(secret);
 if(raw.byteLength!==32||encode64(raw)!==secret)return null;
 // A server-only random key prevents offline checking of short patterns from a database copy alone.
 const key=()=>crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const bytes=p=>bits.encode('portfolio-shortcut/v1:'+p.join(','));
 return {
  async matches(req,pattern){
   if(!await allow(req,'shortcut/check'))return 'limited';
   if(!isShortcutPattern(pattern))return false;
   const row=await db.prepare('SELECT tag FROM portfolio_shortcut WHERE singleton=1').first();
   if(!opaque(row?.tag))return false;
   return crypto.subtle.verify('HMAC',await key(),decode64(row.tag),bytes(pattern));
  },
  async replace(req,pattern){
   if(!await allow(req,'shortcut/settings'))return 'limited';
   if(pattern===null){
    await db.prepare('DELETE FROM portfolio_shortcut WHERE singleton=1').run();
    return true;
   }
   if(!isShortcutPattern(pattern))return false;
   const tag=encode64(new Uint8Array(await crypto.subtle.sign('HMAC',await key(),bytes(pattern))));
   await db.prepare('INSERT INTO portfolio_shortcut(singleton,tag) VALUES(1,?) ON CONFLICT(singleton) DO UPDATE SET tag=excluded.tag').bind(tag).run();
   return true;
  },
 };
}
