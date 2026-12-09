// Local runtime harness only. No route, secret or binding in this file belongs in production.
import {composePortfolioWorker} from './compose-portfolio-worker.mjs';
import publicWorker from 'fixture-public-artifact';
import signInHTML from '../sign-in.html';
import signInScript from 'fixture-text:../sign-in.mjs';
import passkeyBrowser from 'fixture-text:../portfolio-passkey-browser.mjs';

const composed=composePortfolioWorker({publicWorker,
 assets:{signInHTML,signInScript,passkeyBrowser,trackerHTML:'Fixture tracker'},
});

export default {
 async fetch(req, env, ctx) {
  // The test seeds only a known fixture hash directly into a local D1 database.
  return composed.fetch(req,{
   PORTFOLIO_AUTH_DB:env.FIXTURE_DB,PORTFOLIO_EDGE_RATE:env.FIXTURE_RATE,
   PORTFOLIO_PRIVATE_ENABLED:'true',PORTFOLIO_OWNER_ENABLED:'true',PORTFOLIO_ENROLLMENT_ENABLED:'true',
   PORTFOLIO_OWNER_HANDLE:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
   PORTFOLIO_TRACKER_RPC_TOKEN:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
   PORTFOLIO_TRACKER:{async listTrackerRows(){return {status:200,data:{fixture:true}};}},
  },ctx);
 },
};
