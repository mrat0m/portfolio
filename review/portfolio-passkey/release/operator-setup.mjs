// Offline operator helper. It never serves an HTTP request or verifies the owner itself.
import {createHash,randomBytes} from 'node:crypto';

// The caller must verify the exact owner through the existing private channel before executing this transaction.
// Lost-device recovery also requires explicit authorization to revoke the portfolio's existing devices.
export function makeOwnerSetupBatch({ownerVerified,recover=false,revocationConfirmed=false}){
 if(ownerVerified!==true || (recover&&revocationConfirmed!==true))
  throw new Error('Verified owner authorization is required');
 const code=randomBytes(32).toString('base64url');
 const hash=createHash('sha256').update(code).digest('base64url');
 const batch=[{sql:'DELETE FROM portfolio_setup'}];
 if(recover)batch.push(
  {sql:'UPDATE portfolio_generation SET generation=generation+1 WHERE singleton=1'},
  {sql:'DELETE FROM portfolio_flows'},
  {sql:'UPDATE portfolio_keys SET revoked=1,issue_marker=NULL WHERE revoked=0'},
  {sql:'DELETE FROM portfolio_sessions'},
 );
 // Use the database clock. The plaintext may go only to the verified owner privately, never into SQL, logs or a URL.
 batch.push({sql:'INSERT INTO portfolio_setup(token_hash,expires) VALUES (?,unixepoch()+180)',params:[hash]});
 return {code,batch};
}
