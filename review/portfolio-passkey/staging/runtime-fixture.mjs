// Local runtime harness only. No route, secret or binding in this file belongs in production.
import {portfolioPasskey} from '../portfolio-passkey.mjs';
import {portfolioPasskeyStore} from '../portfolio-passkey-store.mjs';
import {privatePortfolioRoutes} from '../private-routes.mjs';
import {portfolioRateLimiter} from './rate-limit.mjs';
import signInHTML from '../sign-in.html';
import signInScript from 'fixture-text:../sign-in.mjs';
import passkeyBrowser from 'fixture-text:../portfolio-passkey-browser.mjs';

export default {
 async fetch(req, env) {
  const store=portfolioPasskeyStore(env.FIXTURE_DB);
  const ownerHandle='AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const passkey=portfolioPasskey({
   store, ownerHandle, ownerIsActive: async()=>true,
   // The test seeds only a known fixture hash directly into a local D1 database.
   authoriseSetup: async()=>false,
   allowRequest: portfolioRateLimiter({db:env.FIXTURE_DB,edge:env.FIXTURE_RATE,ownerHandle}),
  });
  const handle=privatePortfolioRoutes({
   passkey, privateAssets:{signInHTML, signInScript, passkeyBrowser, trackerHTML:'Fixture tracker'},
   trackerRecords:async()=>({status:200,data:{fixture:true}}),
  });
  return (await handle(req))??new Response('Public fixture');
 },
};
