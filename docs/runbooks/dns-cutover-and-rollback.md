# Runbook: transscendsurvival.org DNS cutover & rollback

Operational runbook for the apex/`www` domain of this site. Spelling is
**tranSScend** (double-s) — not a typo.

## Current verified state (2026-06-23)

- **Registrar:** Cloudflare Registrar. The `.org` parent currently delegates to
  `izabella.ns.cloudflare.com` and `sullivan.ns.cloudflare.com`.
- **Current DNS authority:** Cloudflare zone
  `602400322c1ecac4983542c76af90115`.
- **Desired serving posture:** Cloudflare Pages serves the apex and `www`.
  GitHub Pages is retained only as an explicitly manual, disabled-by-default
  rollback target (`static/CNAME` = `transscendsurvival.org`), not a CI/CD or
  normal `www` path.
- **Desired DNS records in Cloudflare:**

  | Name  | Type  | Value                                                                              |
  | ----- | ----- | ---------------------------------------------------------------------------------- |
  | apex  | CNAME | `transscendsurvival-org.pages.dev` (proxied / orange-cloud)                        |
  | `www` | CNAME | `transscendsurvival-org.pages.dev` (proxied / orange-cloud)                        |

  Both CNAMEs are intentionally proxied because the Cloudflare Pages custom
  domains are active and serving. `www` as raw A/AAAA records is still wrong; it
  must remain a CNAME, but that CNAME now points to the Pages project and is
  orange-clouded.

- **Resolved drift on 2026-06-23:** the earlier rollback posture kept `www` on
  GitHub Pages as a DNS-only redirect. That left the secondary public hostname on
  a different serving path from the apex. The reviewed posture now makes both
  apex and `www` Cloudflare Pages custom domains with proxied CNAMEs declared in
  `infra/cloudflare/zone.json`. `/blog` browser hydration must pass on both
  hostnames against the public Tinyland broker.
- **DNSSEC:** active. Cloudflare Registrar publishes the parent DS and
  Cloudflare signs the zone.
- **CF Pages (`transscendsurvival-org`):** builds via
  `.github/workflows/cloudflare-pages-production-v2.yml` from an exact `main` SHA
  after both canonical CI authority jobs succeed and the fail-closed repository
  variable `CLOUDFLARE_PAGES_PRODUCTION_ENABLED=true`. The production apex and
  `www` hostnames are attached and active. `tss.tinyland.dev` belongs to the
  separate `tss-shadow` project; this production workflow does not update it.

```text
Cloudflare Registrar          Cloudflare DNS (current)          Cloudflare Pages
  NS -> Cloudflare pair   -->  proxied apex + www CNAMEs   -->   transscendsurvival-org

GitHub Pages remains explicit rollback only:
  static/CNAME = transscendsurvival.org
  github-pages-rollback-v2.yml = manual exact-main publisher, disabled by default
```

## ROLLBACK: revert apex serving to GitHub Pages

This is the normal application-level rollback if Cloudflare Pages serving
regresses but Cloudflare DNS authority is healthy. Do **not** revert NS for an
application-level Pages issue.

Before changing DNS, emit the typed `github-pages-rollback-v2` repository
dispatch with the exact current-main SHA and `confirm_rollback=true`. The
repository variable `BLOG_GITHUB_PAGES_ROLLBACK_ENABLED` must be exactly `true`,
and canonical CI plus private-CV consistency must be green for that SHA. The
live `github-pages` environment has a main-branch policy but no required
reviewer; do not treat it as an approval gate. The legacy `deploy-pages.yml`
workflow ID is disabled and must remain so.

```sh
SHA="$(gh api repos/Jesssullivan/jesssullivan.github.io/commits/main --jq .sha)"
gh api --method POST repos/Jesssullivan/jesssullivan.github.io/dispatches \
  -f event_type=github-pages-rollback-v2 \
  -f "client_payload[source_sha]=$SHA" \
  -f 'client_payload[confirm_rollback]=true'
```

Replace the proxied apex CNAME with the GitHub Pages A/AAAA set, and move `www`
back to the GitHub Pages DNS-only CNAME:

| Name | Type | Value | Proxy |
| ---- | ---- | ----- | ----- |
| apex | A | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | DNS-only |
| apex | AAAA | `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153` | DNS-only |
| `www` | CNAME | `jesssullivan.github.io` | DNS-only |

After the live change, update `infra/cloudflare/zone.json` back to the GitHub
Pages posture in review, run `scripts/cf-dns-check.mts`, then run
`npm run test:production-health`.

## ROLLBACK: revert authority to DreamHost nameservers

The GitHub Pages records are still **staged in the DreamHost zone**, so a
rollback from the current Cloudflare NS delegation is a registrar-side NS change
in Cloudflare Registrar to the DreamHost nameservers. No record re-entry is
needed if the staged DreamHost zone still matches the table above. If the parent
already shows DreamHost, there is nothing to roll back at the delegation layer.

**When to roll back:** Cloudflare is the DNS failure mode (zone-wide SERVFAIL,
signing breakage you can't fix forward, account/billing lockout) AND DreamHost
authoritative DNS is healthy again. Do **not** roll back casually to escape
application-level, Pages-custom-domain, or `www` canonical drift; those are
record/serving bugs. Also do **not** roll back to escape the original P0 unless
DreamHost has been re-verified healthy, because that P0 was DreamHost's
authoritative platform SERVFAILing apex AAAA/SOA with dead TCP/53.

**DNSSEC interaction — do this FIRST:**

> If a DS record is present at the registrar, you **MUST remove the DS in
> Cloudflare Registrar BEFORE reverting NS.** Otherwise validating resolvers
> follow the DS to a DNSSEC chain that DreamHost's nameservers don't serve →
> hard **SERVFAIL** for every validating client.

Order:

1. **Remove the DS** in the Cloudflare Registrar DNSSEC panel. Confirm it is gone
   from the parent (`.org`) before continuing:
   `dig DS transscendsurvival.org @a0.org.afilias-nst.info` → no DS.
2. **Revert NS** in Cloudflare Registrar from the Cloudflare pair back
   to `ns1.dreamhost.com`, `ns2.dreamhost.com`, `ns3.dreamhost.com`. Skip this
   if the `.org` parent already returns the DreamHost nameservers.
3. Verify DreamHost is authoritative and serving the staged records (both
   families + SOA + TCP):

   ```sh
   dig @ns1.dreamhost.com SOA  transscendsurvival.org +short
   dig @ns1.dreamhost.com A    transscendsurvival.org +short
   dig @ns1.dreamhost.com AAAA transscendsurvival.org +short
   dig @ns1.dreamhost.com AAAA transscendsurvival.org +tcp +short
   ```

**Propagation expectation:** an NS change at the registrar is a parent-zone
(`.org`) delegation update. Allow **up to ~24–48h** for global propagation,
though most resolvers pick it up far sooner; the `.org` NS TTL bounds it. DS
removal must clear the parent before NS revert lands or validators SERVFAIL
during the overlap. Re-running DNSSEC enablement later is cheap; a stuck DS is
an outage — always pull DS first.

## DNSSEC completion / verification

Cloudflare Registrar owns the domain, so DNSSEC is a one-click Cloudflare
Registrar path. Current expected state:

- Cloudflare zone DNSSEC status: `active`.
- Parent `.org` DS:

  ```text
  transscendsurvival.org. IN DS 2371 13 2 E5C53E67B018ACAA709DA0AEA03C5F1E58A57059AF5D56E9BCD6A55DF224E8DB
  ```

  key_tag `2371`, algorithm `13` (ECDSAP256SHA256), digest_type `2` (SHA-256).

Verify the chain:

   ```sh
   dig +dnssec transscendsurvival.org @izabella.ns.cloudflare.com   # expect RRSIG
   dig DS transscendsurvival.org @a0.org.afilias-nst.info +short     # DS visible at parent
   ```

   Then confirm a clean chain end-to-end with **DNSViz**
   (`https://dnsviz.net/d/transscendsurvival.org/dnssec/`) — no SERVFAIL, no
   bogus, secure all the way to the `.org` anchor.

## HARD RULE: never proxy a production hostname before the Pages custom domain is active

Pointing apex at the **proxied** `transscendsurvival-org.pages.dev` CNAME caused
**two transient outages on 2026-06-22**. Root cause: the Pages custom domain
validates via **public DNS** (which lagged the NS flip), so Cloudflare's anycast
edge received apex traffic **before** the Pages custom domain was active →
connection refused / timeout.

That does **not** mean "proxied Pages CNAME is always wrong." It means the order
matters. The safe sequence for any future CF Pages serving-cut is:

1. Add apex + `www` as **custom domains** on the `transscendsurvival-org` Pages
   project. Let them **validate to ACTIVE** with a **cert issued** while the
   current production DNS still points at the known-good target. Validation rides
   the existing public DNS; serving is unaffected.
2. Only **after** each custom domain reads ACTIVE / cert-issued, change the
   matching record in Cloudflare to the proxied Pages target.
3. Have this rollback ready: point apex back to the GitHub Pages
   A/AAAA set above and `www` back to the GitHub Pages CNAME.
4. Verify both families + TLS on apex and `www` before declaring the cut done.

Never let a production hostname resolve to proxied `pages.dev` until the matching
Pages custom domain is pre-validated and serving. Once that is true and
`zone.json` declares the Pages posture, the drift guard is inverted: every
declared Pages hostname **must** remain a proxied Pages CNAME, and a grey record
is a regression.

## Going forward: change DNS via IaC, not the dashboard

Author DNS as code. Note the shipped design is **declare-then-verify**, NOT
auto-apply: `infra/cloudflare/zone.json` is the desired-state record set, and
`scripts/cf-dns-check.mts` is a **read-only drift detector** (GET only — it never
creates/updates/deletes). There is intentionally **no apply path**; mutation
stays manual.

The IaC-first loop for any DNS change:

1. **Edit `infra/cloudflare/zone.json`** first — change the desired record set
   (and `invariants` / `dnssec` if relevant) in a reviewed PR. Editing this file
   changes what "no drift" means, not the live zone.
2. **Apply the change manually** to Cloudflare (dashboard or API) to match the
   new desired state. Keep the live edit minimal and identical to the PR.
3. **Verify zero drift:** run `scripts/cf-dns-check.mts`
   (`CLOUDFLARE_API_TOKEN` in env, using a Zone/DNS Read-only token). It fails loudly
   on apex proxy-posture drift, apex drifting off its declared type/target, `www`
   off CNAME, any declared-vs-live mismatch, or DNSSEC disabled. DNSSEC pending
   is only acceptable during a deliberate registrar/DS transition window.
4. The host-agnostic checks (`scripts/check-production-health.mts`,
   `.github/workflows/production-health-v2.yml`, the `workers/dns-guard/` Worker)
   then assert resolution health (non-empty A/AAAA/SOA over UDP + TCP).

Keep `zone.json` and the live zone in lockstep: never change one without the
other in the same change window. The declared posture controls the guard:
GitHub Pages rollback mode forbids proxied production records; Cloudflare Pages
mode requires proxied CNAMEs to the Pages project for every declared Pages
hostname.

## Cloudflare API auth rule

Use least-privilege API tokens. Do **not** ask for, store, or use a Cloudflare
Global API Key for this repo.

Cloudflare documents the Pages REST API with `Authorization: Bearer
$CLOUDFLARE_API_TOKEN` and `Pages Read` / `Pages Write` permissions. Cloudflare
also documents Global API Keys as a legacy auth scheme with the same full
permissions as the user and recommends API tokens when possible.

If a production Pages/DNS change must be made by API rather than the dashboard,
use a short-lived token scoped only to the target account/zone. Start with:

- Account: Cloudflare Pages Write/Edit for the `transscendsurvival-org` Pages
  project.
- Zone: DNS Write/Edit for `transscendsurvival.org`.
- Zone: Zone Read for `transscendsurvival.org`.
- Add SSL/TLS certificate permissions only if the specific endpoint returns a
  permission error that names that permission.

Before any mutation, verify the token with read-only calls. During mutation,
log only endpoint paths, status codes, object IDs, and Cloudflare Ray IDs. Never
log token values or authorization headers.

## Verification one-liners

```sh
# Current parent delegation — this is the real public authority today.
dig NS transscendsurvival.org @a0.org.afilias-nst.info +short
dig DS transscendsurvival.org @a0.org.afilias-nst.info +short

# Current Cloudflare authority — both families + SOA must answer non-empty.
dig @izabella.ns.cloudflare.com AAAA transscendsurvival.org +short
dig @izabella.ns.cloudflare.com A    transscendsurvival.org +short
dig @izabella.ns.cloudflare.com SOA  transscendsurvival.org +short
dig @sullivan.ns.cloudflare.com AAAA transscendsurvival.org +short

# TCP/53 must work (the DreamHost P0 had dead TCP/53).
dig @izabella.ns.cloudflare.com AAAA transscendsurvival.org +tcp +short
dig @izabella.ns.cloudflare.com SOA  transscendsurvival.org +tcp +short

# HTTP over BOTH families — IPv6 Happy-Eyeballs visitors are the canary.
curl -4 -sSI https://transscendsurvival.org/ | head -n1
curl -6 -sSI https://transscendsurvival.org/ | head -n1
curl -4 -sSI https://www.transscendsurvival.org/ | head -n1   # www cert must present
curl -6 -sSI https://www.transscendsurvival.org/ | head -n1

# SERVFAIL repro (the original outage signature). Healthy = NOERROR + an answer;
# a SERVFAIL or empty AAAA here is the failure that broke IPv6 visitors.
dig AAAA transscendsurvival.org +short            # via your default resolver
for r in 1.1.1.1 8.8.8.8 9.9.9.9 208.67.222.222; do \
  echo "== $r =="; dig @"$r" AAAA transscendsurvival.org +noall +comments | grep -i status; \
done

# DNSSEC chain.
dig +dnssec transscendsurvival.org @izabella.ns.cloudflare.com
dig DS transscendsurvival.org @a0.org.afilias-nst.info +short

# IaC drift: live Cloudflare zone vs infra/cloudflare/zone.json (read-only, GET-only).
# Automated DNS drift is parked; run this directly with a read-only token.
CLOUDFLARE_API_TOKEN=… npx tsx scripts/cf-dns-check.mts
```

## Social actor cutover

[The infrastructure change](https://github.com/Jesssullivan/jesssullivan-infra/pull/144)
owns the tunnel CNAME and the apex redirect. The record in
`infra/cloudflare/zone.json` describes the intended state for the read-only
drift check. Until the operator enables the CNAME, that check reports the
missing record.

Keep this blog revision off production until the social resolver works.
The CNAME for `social.transscendsurvival.org` must point to
`da3ffda2-68ee-46d1-aa55-ec8dae2bd471.cfargotunnel.com` with the proxy on
and TTL set to automatic. Check the tunnel and the resolver first.

1. Look up `acct:jess@transscendsurvival.org` on the social host. The JRD
   must name that subject. The ActivityPub self link must be
   `https://social.transscendsurvival.org/ap/actors/FoIOFN6QbhyrlKqpkT6nsQ`.
   Verify that the actor answers there and an unknown account returns 404.
2. Coordinate the blog release with the final redirect step in the infrastructure
   change. The zone forwards the exact apex WebFinger path with a 302.
   The Pages Function redirects the same path on www and Pages hosts.
   Both preserve the query. No static actor response remains.
3. On each host check a known and an unknown account, without following
   the redirect first. Confirm the exact social host and query in
   `Location`. Follow once to verify each resolver response. Check that
   `/.well-known/projection.json` still belongs to the blog.

For rollback keep the resolver available until both redirects are removed.
Revert the blog cutover and the apex rule together. A rollback to the old
static file can give unrelated lookups the old actor. Check every hostname
after the change. DNS and ruleset writes stay in the infrastructure stack.

## Secrets (names only — never print values)

- Lab SOPS: `["infrastructure"]["cloudflare_api_token" | "cloudflare_account_id" | "dreamhost_api_key"]`.
- Direct drift verification: operator-custodied Zone/DNS Read token. No active
  scheduled workflow owns this credential.
- CI: separate `CLOUDFLARE_API_TOKEN` credentials for bounded Pages/purge writes.
- Never use broad SOPS decrypts for debugging, including `sops -d`, `sops --decrypt`,
  or `sops ... | grep`. Extract one key by path with `sops --extract`, put it in
  an environment variable without echoing it, and unset it after use.
- If a credential value is exposed in a terminal transcript, chat transcript, CI
  log, or PR comment, treat it as compromised. Revoke or rotate the credential,
  then update SOPS and CI secrets with the replacement.
