# Portfolio-first passkey — review only

The public portfolio remains open. The private entry will be `/private/` on the exact host `clinston.astropoint.co.uk`. The deployment uses a passkey issued directly to that site, not an Access login or an AstroPoint account session. The tap gesture only leads to that entry point.

The server module and its SQL store are isolated from production. They require an independently verified owner bootstrap, a trusted per-account and per-client rate limiter, a dedicated authentication database, and a separate scoped service connection for tracker data. None is connected here. No sign-in route, gesture, secret or session has been deployed.

## Integration requirements

- Bind only the exact canonical HTTPS host. Legacy domain and preview builds must not serve private controls or accept challenges.
- Keep every private asset and record behind the verified portfolio session. Allow only the minimum named tracker actions on the server-to-server connection; do not forward browser cookies to AstroPoint or attach its production database to the portfolio.
- Serve no third-party scripts from the canonical portfolio origin. Add a restrictive content security policy to public and private pages, then verify it with the built assets. The private UI and public portfolio intentionally share an origin, so a script served on that origin needs the same scrutiny.
- Turn the tap sequence into an unobtrusive Home shortcut. Allow reset or change in authenticated settings. The preference is local to the current browser and never an account credential.
- Set up the first device through an independently verified owner recovery path, then verify a real passkey on the owner’s phone and a recovery method before any cutover. Keep the existing protected tracker available until then.
- Check the real Workers/D1 build, cold restarts and concurrent requests, anonymous access, device sign-in and backup access. The local tests use real option generation and rejection of a malformed assertion, with stubs for successful verification. They are not evidence that any production login is available.

References: [WebAuthn](https://www.w3.org/TR/webauthn-3/) and [SimpleWebAuthn server](https://simplewebauthn.dev/docs/packages/server).

## Local Worker runtime check

The `staging/` harness exercises the existing review code inside local workerd,
with Miniflare's real D1 and rate-limiter bindings and a fake tracker. It is not
a deployment entrypoint. Run `node staging/runtime-fixture.test.mjs` with
`miniflare` and `esbuild` installed, or specify their package entrypoints in
`PORTFOLIO_MINIFLARE` and `PORTFOLIO_ESBUILD`. It checks that signed-out
requests cannot read records, that only one concurrent request consumes a setup
code, and that reuse still fails after a restart. It also checks the shared
owner quota across clients. Production wiring must verify the client address is
supplied by the Cloudflare edge for the direct custom domain and not a header
from another Worker or a proxy. Nothing in the fixture verifies an enrolled
device, the real owner bootstrap, or the connection to production tracker data.

The review composition consumes the exact deployed public Worker module
(downloaded separately, not committed). Verify it with
`PORTFOLIO_PUBLIC_ARTIFACT=/absolute/path/public-worker.mjs node staging/compose-portfolio-worker.test.mjs`,
and set the same variable for the workerd fixture to compare against that
artifact rather than a stub. The composition requires a dedicated auth database,
an edge rate-limit binding, and a named tracker service. It never forwards
browser credentials or attaches a general AstroPoint database. The off toggle
stops the private Worker path; it does not change the existing edge bookmark.
A real browser still needs to confirm that the proposed CSP does not affect the
public layout. No deployment or bind should be inferred from the test.

## Optional name shortcut

Build the portfolio with `REACT_APP_PRIVATE_SHORTCUT=true` only after
the independent passkey login is ready. The Home heading keeps its normal
layout. Tapping the chosen letter positions opens `/private/` and never
authenticates anyone. The dashboard’s shortcut settings stay behind the
portfolio session. No shortcut is configured by default: the signed-in owner
sets four letter positions, and the Worker stores only an HMAC generated with
a separate random secret, never the pattern itself or a browser preference.
The same configured sequence works on supported browsers. Rate limits apply
to guesses; a successful match returns no session. The regular private bookmark
continues to work without a shortcut and always requires passkey verification.

The authenticated tracker template is a private build input, not a public
static asset. The checkout can run the mobile shortcut fixture against the
compiled public build and the combined fixture against the private packaged
template and an isolated fake tracker Worker. No live changes are made by
these tests. For a later release, apply the additive shortcut table migration and
set a new, independently generated 32-byte base64url `PORTFOLIO_SHORTCUT_KEY`
secret only for the portfolio Worker. There is no shortcut endpoint during
device-enrollment-only mode. Rotating the key makes the old tag unusable; the
signed-in owner can set a replacement.
