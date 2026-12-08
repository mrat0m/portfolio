// Separate rate limits for the exact owner and the edge-verified client. Do not store IPs in D1.
const buckets = new Map([
 ['enroll/start', 'enroll'], ['enroll/finish', 'enroll'],
 ['login/start', 'login'], ['login/finish', 'login'],
 ['shortcut/check', 'shortcutCheck'], ['shortcut/settings', 'shortcutSettings'],
]);
const caps = {enroll: 12, login: 30, shortcutCheck: 12, shortcutSettings: 6};

export function portfolioRateLimiter({db, edge, ownerHandle, now=()=>Math.floor(Date.now()/1000)}) {
 return async (req, operation) => {
  const bucket=buckets.get(operation);
  const client=req.headers.get('CF-Connecting-IP');
  if (!bucket || !/^[\da-f:.]{3,45}$/i.test(client??'') || !edge || !db) return false;
  try {
   if (!(await edge.limit({key: bucket+':'+client}))?.success) return false;
   // All Cloudflare locations share this D1 counter. The fixed owner/category keys cannot grow per visitor.
   const window=Math.floor(now()/60);
   const count=await db.prepare(`INSERT INTO portfolio_rate_buckets (bucket, window, count) VALUES (?, ?, 1)
    ON CONFLICT(bucket) DO UPDATE SET window=excluded.window,
    count=CASE WHEN portfolio_rate_buckets.window=excluded.window THEN portfolio_rate_buckets.count+1 ELSE 1 END
    WHERE excluded.window>portfolio_rate_buckets.window OR
    (excluded.window=portfolio_rate_buckets.window AND portfolio_rate_buckets.count<?)
    RETURNING count`).bind(ownerHandle+':'+bucket,window,caps[bucket]).first();
   return Boolean(count);
  } catch { return false; }
 };
}
