// Local SQL-only test: old sessions and in-flight enrollment cannot survive verified recovery.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeOwnerSetupBatch} from './operator-setup.mjs';
import {portfolioPasskeyStore} from '../portfolio-passkey-store.mjs';

assert.throws(()=>makeOwnerSetupBatch({ownerVerified:false}));
assert.throws(()=>makeOwnerSetupBatch({ownerVerified:true,recover:true}));
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../portfolio-passkey.sql',import.meta.url),'utf8'));
function statement(sql,args=[]){
 const st=db.prepare(sql);
 return {bind(...p){return statement(sql,p);},first(){return st.get(...args);},
  run(){return {meta:{changes:st.run(...args).changes}};}};
}
function apply(batch){
 db.exec('BEGIN IMMEDIATE');
 try{for(const q of batch) db.prepare(q.sql).run(...(q.params??[]));db.exec('COMMIT');}
 catch(e){db.exec('ROLLBACK');throw e;}
}
const store=portfolioPasskeyStore({prepare:statement});
const before=await store.generation();
const old={id:'old-device',publicKey:Uint8Array.of(1),counter:0};
assert.ok(await store.insertCredential(old,3,before));
db.prepare('INSERT INTO portfolio_flows VALUES (?,?,?,unixepoch()+120)').run('old-flow','enroll',before+':fixture');
db.prepare('INSERT INTO portfolio_sessions VALUES (?,?,unixepoch()+900)').run('old-session',old.id);
const bootstrap=makeOwnerSetupBatch({ownerVerified:true});
assert.ok(bootstrap.batch.every(q=>!JSON.stringify(q).includes(bootstrap.code)));
apply(bootstrap.batch);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM portfolio_keys WHERE revoked=0').get().n,1);
const recovery=makeOwnerSetupBatch({ownerVerified:true,recover:true,revocationConfirmed:true});
apply(recovery.batch);
assert.equal(await store.generation(),before+1);
assert.equal(await store.findSession('old-session',Math.floor(Date.now()/1000)),false);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM portfolio_flows').get().n,0);
assert.equal(await store.insertCredential({...old,id:'racing-old-flow'},3,before),false);
assert.equal(await store.insertCredential({...old,id:'verified-new-flow'},3,before+1),true);
const newHash=createHash('sha256').update(recovery.code).digest('base64url');
const oldHash=createHash('sha256').update(bootstrap.code).digest('base64url');
assert.equal(await store.consumeSetup(oldHash,Math.floor(Date.now()/1000)),false);
assert.equal(await store.consumeSetup(newHash,Math.floor(Date.now()/1000)),true);
assert.equal(await store.consumeSetup(newHash,Math.floor(Date.now()/1000)),false);
console.log('Verified recovery alone revokes previous sessions and stale enrollment while keeping new setup one-use.');
