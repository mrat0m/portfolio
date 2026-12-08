// On-device preference only; no pattern or device information is sent to the server.
import { readTapPattern, saveTapPattern, resetTapPattern } from '/private/tap-shortcut.mjs';
const panel=document.getElementById('portfolio-shortcut-settings');
if(panel){
 const letters=[...'ClinstonAntony'];
 const output=document.getElementById('portfolio-shortcut-message');
 const choice=document.getElementById('portfolio-shortcut-choices');
 let storage;
 try{storage=window.localStorage;}catch{ /* A blocked preference must not stop dashboard use. */ }
 let draft=[];
 function draw(){
  const labels=letters.map((_,i)=>i+1);
  choice.replaceChildren(...labels.map(position=>{
   const b=document.createElement('button');
   b.type='button';
   b.textContent=letters[position-1];
   b.setAttribute('aria-label','Letter '+letters[position-1]+', position '+position);
   b.addEventListener('click',()=>{
    if(draft.length===8)return;
    draft.push(position-1);
    output.textContent='New sequence: '+draft.map(i=>letters[i]+' ('+(i+1)+')').join(', ');
   });
   return b;
  }));
 }
 draw();
 const showCurrent=()=>output.textContent='Saved sequence on this device: '+readTapPattern(storage).map(i=>letters[i]+' ('+(i+1)+')').join(', ');
 showCurrent();
 document.getElementById('portfolio-shortcut-clear').addEventListener('click',()=>{draft=[];output.textContent='Tap four to eight letters to choose a new shortcut.';});
 document.getElementById('portfolio-shortcut-save').addEventListener('click',()=>{
  if(draft.length<4){output.textContent='Choose at least four letters.';return;}
  const ok=saveTapPattern(storage,draft);
  if(ok){draft=[];showCurrent();}else output.textContent='This browser did not let me save the shortcut.';
 });
 document.getElementById('portfolio-shortcut-reset').addEventListener('click',()=>{
  if(resetTapPattern(storage)){draft=[];showCurrent();}else output.textContent='This browser did not let me reset the shortcut.';
 });
}
