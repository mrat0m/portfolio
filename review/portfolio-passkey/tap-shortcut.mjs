// Letter positions are a shortcut only. The matcher never grants access or creates a session.
const defaultPattern=Object.freeze([0,4,9,12]);
export function validPattern(value){
 return Array.isArray(value)&&value.length>=4&&value.length<=8
  &&value.every(i=>Number.isInteger(i)&&i>=0&&i<14);
}
export function readTapPattern(storage){
 try{
  const pattern=JSON.parse(storage.getItem('portfolio-tap-shortcut-v1')||'null');
  if(validPattern(pattern))return pattern;
 }catch{ /* When storage is unavailable, the default still opens the sign-in page. */ }
 return [...defaultPattern];
}
export function saveTapPattern(storage,pattern){
 if(!validPattern(pattern))return false;
 try{storage.setItem('portfolio-tap-shortcut-v1',JSON.stringify(pattern));return true;}catch{return false;}
}
export function resetTapPattern(storage){
 try{storage.removeItem('portfolio-tap-shortcut-v1');return true;}catch{return false;}
}
export function makeTapMatcher(pattern,clock=()=>Date.now()){
 if(!validPattern(pattern))throw Error('Invalid tap shortcut');
 const target=[...pattern];let prefix=[], last=0;
 return position=>{
  const at=clock();
  if(!Number.isInteger(position)||position<0||position>=14){prefix=[];return false;}
  if(at-last>5000||at<last)prefix=[];
  last=at;
  prefix.push(position);
  while(prefix.some((digit,index)=>digit!==target[index]))prefix.shift();
  if(prefix.length!==target.length)return false;
  prefix=[];
  return true;
 };
}
