// Bundle a target with its exact public artifact and separately generated private tracker module.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export async function buildPortfolioWorker({publicArtifact,privateArtifact,output,fixtureOrigin,externalPublic=false}) {
 const {build}=await import(process.env.PORTFOLIO_ESBUILD || 'esbuild');
 if(!publicArtifact||!privateArtifact||!output)throw new Error('Explicit release inputs required');
 const canonical='https://clinston-portfolio.astropoint.co.uk';
 // Fixture origin is restricted to this isolated exercise. The production build cannot use a preview RP.
 if(fixtureOrigin&&fixtureOrigin!=='https://portfolio-passkey-fixture.holy-salad-2611.workers.dev')
  throw new Error('Unexpected fixture origin');
 const target=fixtureOrigin??canonical;
 await build({
  entryPoints:[new URL('./portfolio-worker-entry.mjs',import.meta.url).pathname],bundle:true,format:'esm',
  outfile:output,minify:true,loader:{'.html':'text'},plugins:[{name:'private-release-inputs',setup(b){
   b.onResolve({filter:/^release-public-artifact$/},()=>externalPublic?{path:'./public.mjs',external:true}:{path:resolve(publicArtifact)});
   b.onResolve({filter:/^release-private-artifact$/},()=>({path:resolve(privateArtifact)}));
   b.onResolve({filter:/^release-text:/},a=>({path:resolve(a.resolveDir,a.path.slice(13)),namespace:'release-text'}));
   b.onLoad({filter:/.*/,namespace:'release-text'},async a=>({contents:await readFile(a.path,'utf8'),loader:'text'}));
   if(fixtureOrigin)b.onLoad({filter:/(?:portfolio-passkey|private-routes|compose-portfolio-worker)\.mjs$/},async a=>{
    const src=await readFile(a.path,'utf8');
    return {contents:src.replaceAll(new URL(canonical).hostname,new URL(target).hostname)};
   });
  }}],
 });
}
