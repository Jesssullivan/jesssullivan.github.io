// The id of Jess's fediverse actor, jess@transscendsurvival.org (TIN-8594).
// The hub assigned it once, when it made the actor's key, and it never
// changes. The id string comes from the hub's migrate log, which reported
// "2 matched their keys" for the stored actor rows.
// hub/dhall/content/targets.dhall on xoxd-ai/tinyland.dev main ddc5e4df
// names the actor jess on host social.transscendsurvival.org; it does not
// hold the id itself. That host had no DNS on 2026-12-17, so the live
// document was not fetched.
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
