// Review composition: wrap the existing canonical artifact, not a reconstructed copy of the public site.
import {portfolioPasskey} from '../portfolio-passkey.mjs';
import {portfolioPasskeyStore} from '../portfolio-passkey-store.mjs';
import {privatePortfolioRoutes} from '../private-routes.mjs';
import {portfolioRateLimiter} from './rate-limit.mjs';
import {createShortcutVerifier} from '../shortcut-crypto.mjs';

const canonical='https://clinston.astropoint.co.uk';
const privatePath=(path)=>path==='/private'||path.startsWith('/private/');
const csp="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'";
const noStore={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'};
const verbs=Object.freeze({GET:'listTrackerRows',POST:'createTrackerRow',PUT:'updateTrackerRow',DELETE:'deleteTrackerRow'});

export function composePortfolioWorker({publicWorker,assets}) {
 if (typeof publicWorker?.fetch!=='function') throw new Error('Public artifact is required');
 return {
  async fetch(req,env,ctx) {
   const url=new URL(req.url);
   if (!privatePath(url.pathname)) {
    // Add same-origin protection without rewriting any HTML, route, asset filename or file content.
    const original=await publicWorker.fetch(req,env,ctx);
    if (url.origin!==canonical || !original.headers.get('Content-Type')?.startsWith('text/html')) return original;
    const headers=new Headers(original.headers);
    headers.set('Content-Security-Policy',csp);
    headers.set('Referrer-Policy','strict-origin-when-cross-origin');
    return new Response(original.body,{status:original.status,statusText:original.statusText,headers});
   }
   if (url.origin!==canonical) return new Response(null,{status:404,headers:noStore});
   const enrollmentOnly=env.PORTFOLIO_ENROLLMENT_ONLY==='true';
   if (env.PORTFOLIO_PRIVATE_ENABLED!=='true' || !env.PORTFOLIO_AUTH_DB || !env.PORTFOLIO_EDGE_RATE ||
       (!enrollmentOnly && (!env.PORTFOLIO_TRACKER || !/^[A-Za-z0-9_-]{43}$/.test(env.PORTFOLIO_TRACKER_RPC_TOKEN??''))) || !/^[A-Za-z0-9_-]{43}$/.test(env.PORTFOLIO_OWNER_HANDLE??'')) {
    return new Response(null,{status:503,headers:noStore});
   }
   const ownerHandle=env.PORTFOLIO_OWNER_HANDLE;
   const db=env.PORTFOLIO_AUTH_DB;
   const limiter=portfolioRateLimiter({db,edge:env.PORTFOLIO_EDGE_RATE,ownerHandle});
   const shortcut=enrollmentOnly?null:createShortcutVerifier({secret:env.PORTFOLIO_SHORTCUT_KEY,db,allow:limiter});
   const passkey=portfolioPasskey({
    store:portfolioPasskeyStore(db),ownerHandle,
    // This fixed state is managed outside the web application; no owner can be selected by a request.
    ownerIsActive:async()=>env.PORTFOLIO_OWNER_ENABLED==='true',
    allowRequest:limiter,
    // This Worker has no public enrollment-code issuer; privileged setup writes only a one-time hash.
    authoriseSetup:async()=>false,
   });
   const route=privatePortfolioRoutes({passkey,privateAssets:assets,enrollmentOnly,shortcut,
    allowEnrollment:enrollmentOnly||env.PORTFOLIO_ENROLLMENT_ENABLED==='true',
    async trackerRecords(httpMethod,verifiedOwner,input) {
     const action=verbs[httpMethod];
     if (verifiedOwner!==ownerHandle || !action || typeof env.PORTFOLIO_TRACKER[action]!=='function')
      return {status:503,data:{error:'Tracker unavailable'}};
     // Named service entrypoint only. No headers, browser cookies, account selector or generic URLs cross the binding.
     const service=env.PORTFOLIO_TRACKER;
     // The service credential exists only on the two Workers, not in a browser cookie or build asset.
     const token=env.PORTFOLIO_TRACKER_RPC_TOKEN;
     return action==='listTrackerRows' ? service.listTrackerRows(token) : service[action](token,input);
    },
   });
   return route(req);
  },
 };
}
