// The id of Jess's fediverse actor, jess@transscendsurvival.org (TIN-8594).
// The hub assigned it once, when it made the actor's key, and it never
// changes. The hub migrate log first reported it ("2 matched their keys").
// On 2026-12-17 the hub's own web service returned this exact string as the
// actor document's id and as WebFinger self for acct:jess@transscendsurvival.org,
// read inside the cluster with Host social.transscendsurvival.org. That host
// had no public DNS that day, so no Mastodon server could fetch the actor yet.
// hub/dhall/content/targets.dhall on xoxd-ai/tinyland.dev main ddc5e4df
// names the actor jess on host social.transscendsurvival.org.
//
// Mastodon finds this actor through WebFinger on transscendsurvival.org. The
// blog's own WebFinger answer still names the legacy hub.tinyland.dev actor
// until Jesssullivan/jesssullivan.github.io#333 forwards it to the social host.
//
// src/app.html links rel="me" to this exact string, and
// src/lib/fediverse-head.test.ts holds the template to it. Mastodon drops the
// actor's url, https://transscendsurvival.org, because its host differs from
// the id's host (mismatching_origin? in
// app/services/activitypub/process_account_service.rb), and stores this id as
// the account url. VerifyLinkService then marks the Blog field verified only
// when this page has a rel="me" href equal to the id, compared case-blind
// with no other normalisation (app/services/verify_link_service.rb).
export const PERSONAL_ACTOR_ID = 'https://social.transscendsurvival.org/ap/actors/FoIOFN6QbhyrlKqpkT6nsQ';
