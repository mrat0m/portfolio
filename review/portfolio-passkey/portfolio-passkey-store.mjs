// Store only public keys and hashes of opaque tokens, in a database dedicated to the portfolio.
const toBase64 = value => btoa(String.fromCharCode(...value));
const fromBase64 = value => Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const fromRow = row => row && ({id:row.id,publicKey:fromBase64(row.public_key),counter:row.counter,transports:JSON.parse(row.transports)});

export function portfolioPasskeyStore(db){
 const q=(sql,...args)=>db.prepare(sql).bind(...args);
 const changed = r => r.meta?.changes===1;
 return {
  // One short-lived setup code at a time. The caller is a trusted server-only bootstrap, not a public route.
  async replaceSetup(digest,expires){
   await db.batch([q('DELETE FROM portfolio_setup'),q('INSERT INTO portfolio_setup (token_hash,expires) VALUES (?,?)',digest,expires)]);
  },
  async consumeSetup(digest,now){
   return Boolean(await q('DELETE FROM portfolio_setup WHERE token_hash=? AND expires>? RETURNING token_hash',digest,now).first());
  },
  async putFlow(digest,mode,challenge,expires){
   await q('INSERT INTO portfolio_flows (token_hash,mode,challenge,expires) VALUES (?,?,?,?)',digest,mode,challenge,expires).run();
  },
  async consumeFlow(digest,mode,now){
   const row=await q('DELETE FROM portfolio_flows WHERE token_hash=? AND mode=? AND expires>? RETURNING challenge',digest,mode,now).first();
   return row?.challenge??null;
  },
  async listCredentials(){
   const {results}=await q('SELECT id FROM portfolio_keys WHERE revoked=0 ORDER BY id LIMIT 3').all();
   return results;
  },
  async findCredential(id){
   return fromRow(await q('SELECT id,public_key,counter,transports FROM portfolio_keys WHERE id=? AND revoked=0',id).first());
  },
  async generation(){
   const row=await q('SELECT generation FROM portfolio_generation WHERE singleton=1').first();
   return Number.isSafeInteger(row?.generation)?row.generation:null;
  },
  async insertCredential(key,limit,generation){
   // A recovery can happen while the signature is being checked. Compare generation in the same insertion.
   if(limit!==3||!Number.isSafeInteger(generation)||!(key.publicKey instanceof Uint8Array)||key.publicKey.length>4096)return false;
   const r=await q('INSERT OR IGNORE INTO portfolio_keys (id,public_key,counter,transports) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM portfolio_keys WHERE revoked=0)<? AND EXISTS(SELECT 1 FROM portfolio_generation WHERE singleton=1 AND generation=?)',key.id,toBase64(key.publicKey),key.counter,JSON.stringify(key.transports??[]),limit,generation).run();
   return changed(r);
  },
  // D1 executes the batch transactionally. The marker ties a successful update to exactly this session.
  async createSession(id,previous,counter,digest,expires){
   if(!Number.isSafeInteger(previous)||!Number.isSafeInteger(counter)||previous<0||counter<0||(previous!==0&&counter<=previous))return false;
   const result=await db.batch([
    q('UPDATE portfolio_keys SET counter=?,issue_marker=? WHERE id=? AND revoked=0 AND counter=? AND (issue_marker IS NULL OR issue_marker<>?)',counter,digest,id,previous,digest),
    q('INSERT INTO portfolio_sessions (token_hash,key_id,expires) SELECT ?,id,? FROM portfolio_keys WHERE id=? AND revoked=0 AND issue_marker=?',digest,expires,id,digest)
   ]);
   return changed(result[0])&&changed(result[1]);
  },
  async findSession(digest,now){
   return Boolean(await q('SELECT 1 FROM portfolio_sessions s JOIN portfolio_keys k ON k.id=s.key_id WHERE s.token_hash=? AND s.expires>? AND k.revoked=0',digest,now).first());
  },
  async revokeSession(digest){await q('DELETE FROM portfolio_sessions WHERE token_hash=?',digest).run();},
  // Revocation removes every session that was authorised by the credential.
  async revokeCredential(id){
   await db.batch([q('UPDATE portfolio_keys SET revoked=1,issue_marker=NULL WHERE id=?',id),q('DELETE FROM portfolio_sessions WHERE key_id=?',id)]);
  },
  async pruneExpired(now){
   await db.batch([q('DELETE FROM portfolio_setup WHERE expires<=?',now),q('DELETE FROM portfolio_flows WHERE expires<=?',now),q('DELETE FROM portfolio_sessions WHERE expires<=?',now)]);
  }
 };
}
