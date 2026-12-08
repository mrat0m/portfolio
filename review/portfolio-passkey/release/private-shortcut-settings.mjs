// The current pattern is never returned from the server. Replace it after passkey sign-in.
const panel=document.getElementById('portfolio-shortcut-settings');
if(panel){
 const letters=[...'ClinstonAntony'];
 const output=document.getElementById('portfolio-shortcut-message');
 const choice=document.getElementById('portfolio-shortcut-choices');
 let draft=[];
 for(let index=0;index<letters.length;index++){
  const b=document.createElement('button');
  b.type='button';b.textContent=letters[index];
  b.setAttribute('aria-label','Letter '+letters[index]+', position '+(index+1));
  b.addEventListener('click',()=>{
   if(draft.length===4)return;
   draft.push(index);output.textContent=draft.length+' of 4 taps chosen.';
  });
  choice.append(b);
 }
 document.getElementById('portfolio-shortcut-clear').addEventListener('click',()=>{
  draft=[];output.textContent='Choose four letters in order.';
 });
 async function change(button,pattern){
  button.disabled=true;
  try{
   const response=await fetch('/private/shortcut/settings',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({pattern})});
   if(!response.ok)throw new Error();
   draft=[];output.textContent=pattern?'Shortcut updated.':'Shortcut disabled.';
  }catch{output.textContent='Could not change the shortcut. Sign in again and retry.';}
  finally{button.disabled=false;}
 }
 document.getElementById('portfolio-shortcut-save').addEventListener('click',event=>{
  if(draft.length!==4){output.textContent='Choose four letters.';return;}
  void change(event.currentTarget,[...draft]);
 });
 document.getElementById('portfolio-shortcut-reset').addEventListener('click',event=>void change(event.currentTarget,null));
}
