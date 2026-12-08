// Compile from the private AstroPoint checkout. The output is a deployment input, not a public asset or Git file.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function compilePrivateTracker(source){
 // Treat the existing generated export strictly as data. Do not import or execute code from the input.
 const start=source.indexOf('export const trackerPage=');
 if(start<0) throw new Error('Unexpected tracker template structure');
 const value=source.slice(start+'export const trackerPage='.length).trim().replace(/;$/,'');
 const a=JSON.parse(value);
 if(!a||Object.keys(a).sort().join(',')!=='css,html,js'||['html','css','js'].some(k=>typeof a[k]!=='string'))
  throw new Error('Unexpected tracker asset names');
 function replaceOne(s,needle,replacement){
  if(s.split(needle).length!==2) throw new Error('Unexpected tracker template marker');
  return s.replace(needle,replacement);
 }
 const old='/manage/job-search';
 let trackerHTML=replaceOne(a.html,old+'/style.css','/private/style.css');
 trackerHTML=replaceOne(trackerHTML,old+'/app.js','/private/app.js');
 trackerHTML=replaceOne(trackerHTML,'<button id="new" class="primary">Add application</button>',
  '<div class="portfolio-controls"><button id="new" class="primary">Add application</button><button id="portfolio-logout" type="button">Sign out</button><span id="portfolio-logout-status" role="status"></span></div>');
 // The preference controls are in the gated dashboard, not in the public portfolio.
 trackerHTML=replaceOne(trackerHTML,'</header>','</header><details id="portfolio-shortcut-settings" class="panel"><summary>Tap shortcut</summary><p>This optional four-letter shortcut opens sign-in. It never unlocks the tracker. Use your private bookmark any time.</p><div id="portfolio-shortcut-choices" class="portfolio-controls" aria-label="Name letters"></div><p id="portfolio-shortcut-message" role="status"></p><div class="portfolio-controls"><button id="portfolio-shortcut-clear" type="button">Start a new sequence</button><button id="portfolio-shortcut-save" type="button">Save shortcut</button><button id="portfolio-shortcut-reset" type="button">Disable shortcut</button></div></details><script type="module" src="/private/shortcut-settings.mjs"></script>');
 let trackerScript=replaceOne(a.js,old+'/records','/private/records');
 if([trackerHTML,a.css,trackerScript].some(s=>s.includes(old))) throw new Error('Unexpected legacy tracker references remain');
 trackerScript+=`\n// End only this portfolio session; the existing AstroPoint sign-in is independent.
document.querySelector('#portfolio-logout').addEventListener('click', async (event) => {
 const button=event.currentTarget;
 button.disabled=true;
 try{
  const out=await fetch('/private/auth/logout',{method:'POST',credentials:'same-origin'});
  if(!out.ok)throw new Error();
  location.replace('/private/');
 }catch{
  document.querySelector('#portfolio-logout-status').textContent='Could not sign out. Please try again.';
  button.disabled=false;
 }
});\n`;
 const trackerStyle=a.css+'\n.portfolio-controls{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center}.portfolio-controls [role=status]{font-size:.8rem}\n';
 return {trackerHTML,trackerStyle,trackerScript};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [source,destination]=process.argv.slice(2);
 if(!source||!destination)throw new Error('Usage: package-private-assets.mjs <private template.ts> <private output.mjs>');
 const assets=compilePrivateTracker(await readFile(source,'utf8'));
 await mkdir(dirname(destination),{recursive:true,mode:0o700});
 await writeFile(destination,'// Private build artifact; do not commit or publish as a static file.\nexport default '+JSON.stringify(assets)+';\n',{mode:0o600,flag:'wx'});
}
