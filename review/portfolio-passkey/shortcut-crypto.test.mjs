import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createShortcutVerifier} from './shortcut-crypto.mjs';

let data=null, allowed=true;
const db={prepare(sql){return {
 async first(){return data;},
 async run(){assert.ok(sql.startsWith('DELETE'));data=null;},
 bind(tag){return {async run(){assert.ok(sql.startsWith('INSERT'));data={tag};}};},
};}};
const secret=randomBytes(32).toString('base64url'), opts={db,allow:async()=>allowed};
const a=createShortcutVerifier({...opts,secret});
assert.equal(createShortcutVerifier({...opts,secret:''}),null);
assert.equal(await a.matches({},[1,2,3,4]),false);
assert.equal(await a.replace({},[1,2,3,4]),true);
assert.deepEqual(Object.keys(data),['tag']);
assert.match(data.tag,/^[A-Za-z0-9_-]{43}$/);
assert.equal(await a.matches({},[1,3,2,4]),false);
assert.equal(await a.matches({},[1,2,3,4]),true);
const b=createShortcutVerifier({...opts,secret:randomBytes(32).toString('base64url')});
assert.equal(await b.matches({},[1,2,3,4]),false);
allowed=false;
assert.equal(await a.matches({},[1,2,3,4]),'limited');
assert.equal(await a.replace({},null),'limited');
allowed=true;
assert.equal(await a.matches({},[1,2,3,4]),true);
assert.equal(await a.replace({},null),true);
assert.equal(await a.matches({},[1,2,3,4]),false);
console.log('HMAC secret, order, rate-limit, and absence of plaintext persistence verified.');
