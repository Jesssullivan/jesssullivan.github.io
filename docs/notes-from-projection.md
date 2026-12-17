# Notes from the hub projection

Linear: TIN-8654. Contract: `xoxd-projection/v3`, target `blog`. Module:
`xoxd_projection` 2.0.0, which reads v3 only.

## How notes are fed

1. The operator approves a post in the hub. The hub renders it, signs a
   manifest for target `blog` and serves it at `<base>/projection/v3/blog/`.
2. The hub runs `workflow_dispatch` on `.github/workflows/hub-projection-v2.yml`
   with four inputs: `manifest`, `seq`, `projection_base` and `contract`. That
   workflow holds no credential. `projection/check-dispatch.mjs` refuses a
   `contract` other than `xoxd-projection/v3` first. Then it checks each
   other input against its contract format, the base against `allowedBases`
   in `projection/config.json` and the pinned key against the placeholder.
   Then the run ends.
3. A successful run on `main` starts
   `.github/workflows/cloudflare-pages-production-v2.yml` through
   `workflow_run`. That file always runs from the default branch. Its
   resolver reads the four inputs from the run name, checks them again, and
   requires the exact current `main` SHA with canonical CI, private CV and
   the live kill switch, as for every production publish. A run name with no
   contract, or with another contract, is refused there.
4. Before `npm run build`, the publish job runs
   `bazelisk run --ignore_dev_dependency //projection:step`. The step refuses
   another contract before it reads anything else. Then it uses the
   `xoxd_projection` module to fetch that manifest by its sha256, verify the
   signature against `projection/hub-ed25519.pub`, verify every blob and
   write `src/lib/projection-data`. Any finding fails the build and leaves
   the previous output as it was.
5. The site build reads only `src/lib/projection-data`. An entry whose
   manifest path is `/notes/<slug>` becomes a note.

## The file name of the carrier

The hub must dispatch `.github/workflows/hub-projection-v2.yml` on `main`.
The `v2` in that name, and in the workflow name `Hub projection v2`, is the
generation of this repository's workflow set, as in every other workflow
file here. It is not the contract version. The production workflow names the
carrier by both its name and its path, and the hub's dispatch settings name
the file, so the name stays.

## A build with no dispatch inputs

The last accepted projection is the one the live site serves at
`/.well-known/projection.json`. The step reads that receipt.

- A 404 permits a first build with discovery off. With discovery on,
  a missing receipt stops both a dispatch and a rebuild.
- The site serves a receipt: the step fetches that same manifest from
  `recoveryBase` and verifies it in full, as an equal-seq rebuild.
- Any other answer fails the step, so no build drops live notes by accident.

No file is committed for this and no verification is skipped. The hub needs
only Actions write to start the carrier. A dispatch also reads the live
receipt first and refuses a lower `seq` before it fetches from the hub.

## The first v3 build

Each contract counts its own `seq`. A clean checkout with no live receipt
starts from 0. No v2 receipt is passed to the fetcher.

A receipt of another contract is refused wherever it is read. An
`xoxd-projection/v2` receipt on the live site fails the step. An output
directory that a v2 build left on a developer machine fails the step too,
and the message says to remove `src/lib/projection-data`. The site build
also refuses a post file with no `cover`, `heading` or `blocks`.

## First publication and discovery

Leave the Actions variable `BLOG_NOTES_DISCOVERY_ENABLED` unset for the first
dispatch. A reader who knows `/notes/<slug>` can read the signed note.
The page is public. It asks search engines to skip it with `noindex`.
The build leaves it out of navigation, Pulse, feeds, the sitemap and Pagefind.
The home stream and sky previews still use only the checked-in archive.
The notes list and links to nearby notes stay off.

Check the live receipt at `/.well-known/projection.json` against the dispatched
contract, target, sequence and manifest. Fetch the canonical page. Its
`data-projection-html` value must equal the manifest entry's `html.sha256`.
The digest covers the original HTML before the page adds media controls.
These checks establish which note the site serves. A separate remote
follower must receive the post before discovery opens.

After that proof, set `BLOG_NOTES_DISCOVERY_ENABLED` to `true` and rebuild
through the production workflow. If the setting changes during a build,
the publish step refuses that artifact. A rebuild without dispatch inputs verifies
the live manifest again. Clearing the variable and rebuilding removes the
links and indexes. To withdraw the page itself, publish a signed tombstone.

## The pinned key and the hub origin

`projection/hub-ed25519.pub` holds the hub's projection signing public key:
the 32 raw ed25519 bytes as standard base64. Its fingerprint, the sha256 of
the SPKI DER, is `SHA256:Of2yGf0oxWtl3/FgFX1V1etRLKqCNFZZNeSav9dnJAs=`. It is
a public key. The private half is held by the hub only. The key is the same
under v3.

`allowedBases` and `recoveryBase` in `projection/config.json` are
`https://social.transscendsurvival.org`. That is the hub's planned public
origin for target `blog`. It does not answer until the hub is deployed. Until
then a dispatch fails when it fetches from the hub. A build without inputs
still checks the live receipt.

`projection/step.mjs` refuses a placeholder key for every dispatch and
for discovery. A build with neither dispatch nor discovery can still
build without notes.

## The module

`xoxd_projection` 2.0.0 comes from the registry pinned in `.bazelrc`
(`xoxd-ai/bazel-registry` at `e6bc6a69af88973be3814c2ff38bf3fe1a844131`), as
a normal `bazel_dep` in `MODULE.bazel`, so the public graph
(`--ignore_dev_dependency`) resolves it too. Every `//projection` label
reaches it through `XOXD_PROJECTION` in `projection/module.bzl`. The CI step
"Refuse a stand-in for the xoxd_projection registry module" runs
`projection/check-no-temporary-override.mjs`. It fails if a vendored copy, an
override or another label comes back.

The npm build cannot import a Bazel module. So `src/lib/notes.ts` restates
the module's post types and two of its rules: `showsInHeading` and
`attachmentHeaders`. `src/lib/notes.projection.test.ts` loads the module and
fails when either rule differs from the module's own function on any fixture
post.

## How a note is rendered

The hub renders every block. A post file holds that HTML and the typed data
beside it: `cover`, `heading`, `blocks` and the attachment refs.

- The page shows the hub's HTML inside `NoteBody.svelte`, in the blog's
  prose type and spacing. The styles add no card, box or border. The note
  page and the notes list use the same component, so the list shows each
  note whole.
- A cover is shown above the body. A decorative cover has an empty `alt` and
  no figure, so a screen reader skips it. When its ref carries an integer
  `width` and `height`, the cover `img` carries them too. An image in the
  body is the hub's HTML, so its size comes from the hub's renderer.
- A figure with a label carries its number before its caption, and the prose
  links to it.
- A diagram is an `img` of the static SVG with its `alt`. The page never
  holds the SVG itself. A diagram with no picture yet shows its source as
  code, as the hub renders it.
- A recording is the browser's own audio player with controls.
- A photo set is a set of images, each with its `alt` and caption.
- A video by reference shows its poster. `src/lib/note-media.ts` loads the
  player from `youtube-nocookie.com` in place after a press. Until then the
  page asks the video host for nothing. With no script the poster is a link
  to the player.
- A clip is a short silent video. The same script starts it muted, looping
  and inline, and shows its button: "Pause the clip" while it plays, "Play
  the clip" while it stands. For a reader who asks for reduced motion it
  does not start: she sees the poster and the button, and nothing moves
  until she presses it. A clip that plays stops when she switches reduced
  motion on. With no script the poster stands still.

`src/lib/note-html.ts` reads the hub's HTML with a small tokenizer and
writes two forms of it. It fails the build when the HTML and the typed blocks
disagree, for example when the HTML holds a clip the blocks do not.

- The page body adds search hints only. The site search then indexes the
  `alt` of each image, of a clip and of a diagram with no picture. It skips
  the words of the controls, the TeX source beside a formula and the source
  of a diagram with no picture.
- The feed body is for `feed.xml` and `feed.json`. A clip is its `alt`,
  linked to the file, then its caption. A recording is its title, linked to
  the file, then its description. A diagram with no picture is its `alt`
  and description, never its source. Images keep their `alt`. Every site
  path becomes a full address. The feed holds no media element and no
  control.

The sitemap holds each note's address and day only.

## The sky and home stream

After discovery opens, every accepted build combines the published archive
and all verified notes. `scripts/lib/note-views.mts` starts with the checked-in
embedding and fits the combined collection. The sky, its outline and the
home stream are build outputs in `.svelte-kit/note-home`. The build leaves
the archive and the signed input unchanged. A withdrawn note drops out of
all three outputs on the next accepted build.

The sky uses `note:<slug>` for a projected note. A local article with the
same slug keeps its own star. The note's star, accessible list entry and
stream link open the same `/notes/<slug>` page. Pulse lists the newest five
notes. The full stream and sky take the whole collection.

The home preview stays opt-in. Open `/?flags=home` for the stream and sky,
or `/?flags=constellation` for the sky alone. The discovery switch controls
which notes those views include. Neither preview flag can expose notes before
discovery opens.

## The heading placement

A post can ask for the home page's heading stage, with an optional last day.
`notesInHeading(day)` in `src/lib/server/notes.ts` returns the notes that ask
for it on a `YYYY-MM-DD` day, newest first. Each item carries its last day,
`until`, so a page built on an earlier day can check it again in the
browser. The home page lists summaries under Pulse when discovery is on.
The heading stage shows a placed note with a verified cover through its
last day in New York. A placement with no last day stays until the next
projection removes it. A cover needs dimensions and an image attachment
under that note's own path with the same digest.

## Attachment headers

Each attachment needs three response headers: its exact `Content-Type`,
`X-Content-Type-Options: nosniff` and
`Content-Security-Policy: default-src 'none'; sandbox`. A diagram picture
needs all three, since an SVG opened on its own is a document. Text and
binary downloads also carry `Content-Disposition: attachment` under the
first serving rule of the projection contract.

This site set no response header for a file before this change. Its one
Pages Function answers a held post, and there was no `_headers` file. The
build output is static, so the headers a route returns never reach a reader.

- Cloudflare Pages, the production host, reads the file `_headers` from the
  build output. The route `src/routes/_headers` writes it when a note has an
  attachment: one rule per attachment path, matched whole, so no rule
  reaches a page. With no note attachment no `_headers` file is written.
- The static adapter's precompress step writes a `.br` and a `.gz` copy of
  each `.svg`, so a diagram picture has two more files beside it. Each copy
  gets its own rule: `Content-Type: application/octet-stream`, since its
  bytes are compressed, with the same nosniff and the same policy.
- Cloudflare Pages reads at most 100 header rules, and one rule covers one
  file. The build fails when the notes need more than 100 rules, since an
  attachment must never go out without its headers. A wider rule
  would also match the pages under `/notes/`, so it is not used. Lifting the
  limit needs a Pages Function for `/notes/*/*`, which is a later change.
- GitHub Pages, the manual rollback target, cannot set a header per file.
  A rollback there would serve a diagram picture with the type GitHub
  derives from the file name and with no policy.
- The shadow image serves the build through nginx and does not read
  `_headers`.

## Public routes

Each note attachment must sit under its own `/notes/<slug>` path.
Articles stay in `src/posts`. The build counts and ignores projected
articles and announcements. A verified receipt can exist with zero notes.
The site keeps `/.well-known/webfinger` unchanged.

When discovery is on and notes exist, navigation links to `/notes`.
The list shows 20 per page, newest first. Pulse links to the latest five.
The feeds merge notes by date and a post wins a tie. The sitemap and
Pagefind include the canonical page.

`scripts/lib/note-routes.mts` checks the receipt and canonical page digests
before writing the [Cloudflare Pages redirects](https://developers.cloudflare.com/pages/configuration/redirects/).
Each retired or legacy address that leads to a live note gets a permanent
301 for both slash forms. A withdrawn note without a replacement leaves no
file or redirect, so the static host returns its normal 404. A conflict with
an existing page, withheld article or missing successor stops the build.
The manual GitHub Pages rollback and nginx shadow do not apply `_redirects`.

## Tests

- `//projection:step_test`: the step and the module's fetcher against the
  contract fixtures that the `xoxd_projection` module ships, served from a
  server on a loopback address and fetched over HTTP. It runs both valid
  trees, every case of `cases.json` and the step's own refusals: another
  contract, a v2 receipt, a lower `seq`, a base off the allowlist and the
  placeholder key. A refused projection leaves the previous output
  untouched. The fixtures verify against the contract's fixture public key.
  The module leaves out the key pair file, which also holds the private
  half.
- `src/lib/notes.projection.test.ts`: both valid trees through the same
  fetcher, then a render test for each block kind the fixtures hold, the
  feed body of each media block, the heading list, the header rules and the
  search index that the real indexer writes.
- `src/lib/notes.test.ts` and `src/lib/note-html.test.ts`: placement,
  order, feed items, the heading day, the headers file and what the HTML
  reader refuses.
- `//:playwright_notes_e2e` builds the valid blog fixture twice. First only
  `/notes/first-light` serves the note. With discovery on, `/notes` shows
  it too. The fixture's one note is
  a paragraph, and its media blocks are in an article at a `/blog` path that
  this site does not build. So the media tests answer the note's page data
  request with that article's verified post file, on a phone-sized screen:
  the recording loads, the video frame loads only after a press, and the
  clip starts, pauses and respects reduced motion.
- `e2e/notes-absent.spec.ts` in `//:playwright_chromium_e2e`: the default
  build has no Notes link, no notes routes, no receipt and no headers file.
- `scripts/compare-static-builds.mjs`: compares a build of this branch with
  two builds of the base commit.

What the fixtures do not hold: a note with an attachment, a diagram with no
picture and a clip a browser can play. The attachment route and the
`_headers` route are covered by unit tests on their rules, not by a built
page. The diagram case is tested on a string written in the shape the hub's
renderer writes. The clip tests stand in for the video element's play and
pause, and one test runs the real 24 byte file to check that the page stands
still on its poster.

## Before merge

1. The hub must be live and answering at
   `https://social.transscendsurvival.org`, serving `projection/v3/blog/`
   signed by the pinned key.
2. The operator sets `HUB_DISPATCH_BLOG_CONTRACT=v3` on the hub, so it sends
   the v3 manifest with the `contract` input.
3. The hub's dispatch for target `blog` points at
   `.github/workflows/hub-projection-v2.yml` on `main`.
