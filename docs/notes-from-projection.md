# Publications from the hub

Linear: TIN-8654. Contract: `xoxd-projection/v3`, target `blog`. Module:
`xoxd_projection` 2.0.0, which reads v3 only.

## Publication flow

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
5. The site reads the verified files in `src/lib/projection-data` alongside
   the local archive. The build checks each canonical address against the
   archive, publication holds and legacy redirects. A collision stops it.
   After rendering, the build checks the receipt, signed HTML marker, file
   size, digest and media type of every attachment.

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
dispatch. A reader with a canonical link can read the signed post.
The page is public. It asks search engines to skip it with `noindex`.
The build leaves it out of navigation, Pulse, feeds, the sitemap and Pagefind.
The home stream and sky previews still use only the checked-in archive.
The notes list, new blog entries and links to nearby publications stay off.
The browser compares incoming blog links to digests of the signed and
retired blog paths, so an older broker response cannot list them.

Check `/.well-known/projection.json` against the dispatched contract,
target, sequence and manifest. Fetch every canonical page. Each
`data-projection-html` value must equal the manifest entry's `html.sha256`.
The digest covers the original HTML before the page adds media controls.
Fetch the attachment addresses with no redirect. Compare their media types,
byte counts and digests to the manifest. A separate remote follower must
receive the post before discovery opens.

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

## Rendering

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

The sitemap holds each publication's address and day only.

## The sky and home stream

After discovery opens, every accepted build combines the published archive
and all verified publications. `scripts/lib/note-views.mts` starts with the checked-in
embedding and fits the combined collection. The sky, its outline and the
home stream are build outputs in `.svelte-kit/note-home`. The build leaves
the archive and the signed input unchanged. A withdrawn post drops out of
all three outputs on the next accepted build.

The sky uses `note:<slug>` for a projected note. A local article with the
same slug keeps its own star. The note's star, accessible list entry and
stream link open the same `/notes/<slug>` page. Pulse lists the newest five
publications. The full stream and sky take the whole collection.

The home preview stays opt-in. Open `/?flags=home` for the stream and sky,
or `/?flags=constellation` for the sky alone. The discovery switch controls
which publications those views include. Neither preview can expose them before
discovery opens.

## The heading placement

A post can ask for the home page's heading stage, with an optional last day.
`notesInHeading(day)` in `src/lib/server/notes.ts` returns the posts that ask
for it on a `YYYY-MM-DD` day, newest first. Each item carries its last day,
`until`, so a page built on an earlier day can check it again in the
browser. The home page lists summaries under Pulse when discovery is on.
The heading stage shows a placed post with a verified cover through its
last day in New York. A placement with no last day stays until the next
projection removes it. A cover must match an image under the post's
path and have the same digest. If v3 omits the dimensions, the build reads
them from the verified image header.

## Attachment headers

Each attachment needs three response headers: its exact `Content-Type`,
`X-Content-Type-Options: nosniff` and
`Content-Security-Policy: default-src 'none'; sandbox`. A diagram picture
needs all three, since an SVG opened on its own is a document. Text and
binary downloads also carry `Content-Disposition: attachment` under the
first serving rule of the projection contract.

Pages takes response headers for static files from the generated `_headers`
file. Each attachment path has an exact rule. Compressed copies of SVG and
plain text get separate rules that serve them as binary files. The build
fails above 100 rules because an attachment needs its headers. The static
rollback and nginx shadow do not read this file.

Formal publications can include a PDF and a TeX download. The TeX source
stays plain text. A calendar uses the same plain text type and a `.txt`
path. The hub's anchor supplies the download name `event.ics`.

## Public routes

| Signed kind | Canonical page | Discovery |
| --- | --- | --- |
| Note | `/notes/<slug>` | The notes list shows 20 per page. |
| Article | `/blog/<slug>` | The blog links to the new article. |
| Formal | `/blog/<slug>` | The blog links to the paper and its files. |
| Announcement | `/blog/<slug>` or `/announcements/<slug>` | The blog links to the announcement. |

The current hub uses `/blog` for announcements. The released v3 example
uses `/announcements`. The build preserves the exact address in the signed
manifest. Each attachment must sit below its own publication. The resolver
for `/.well-known/webfinger` remains separate from this release.

All four kinds join the feeds by date. A local post wins a tie. Pagefind
indexes the canonical pages. Events, photos, clips and recordings are blocks
of their containing publication.

## Replacements and withdrawals

`scripts/lib/note-routes.mts` checks the signed routes before it writes
[Pages redirects](https://developers.cloudflare.com/pages/configuration/redirects/).
A replacement gets a permanent 301 for both slash forms. Existing pages,
held posts and missing destinations block an incorrect redirect.

A withdrawal without a replacement removes the static page. The build adds
both slash forms to `_routes.json` and writes path digests to
`/.well-known/withdrawn.json`. The Pages Function checks that digest before
returning 410 with `no-store`. An unrelated URL passes through. The held
post keeps its own 404. The build stops if
[Pages route limits](https://developers.cloudflare.com/pages/functions/routing/)
would drop a rule. Pages allows 100 combined include and exclude rules,
each at most 100 characters. The plain static host answers 404 for removed
files and does not run the Pages Function.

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
- `//:playwright_notes_e2e` builds twice with a signed extension of the
  released blog example. A new in-memory key signs the test fixture. The
  package verifies the full manifest and all blobs on a loopback server.
  The tests open all six publications, check media bytes and headers and
  exercise the TeX and calendar downloads. They check the list, sky,
  stream, search and feeds before and after discovery.
- `//:held_post_edge_404_contract` checks the held page, 410 handler and
  pass-through behavior. The test uses a local asset binding.
- `e2e/notes-absent.spec.ts` checks the build with no projection.
  It has no Notes link, notes routes, receipt or attachment headers.

The fixture clip holds 24 bytes. Tests simulate playback controls and use
the actual file for the fallback to a still poster.

## Before the first live projection

The reader can ship without switching WebFinger. A build with discovery
off, no dispatch and no live receipt keeps the archive alone. To fetch the
first signed publication the hub must serve the approved projection.

1. The hub answers at
   `https://social.transscendsurvival.org`, serving `projection/v3/blog/`
   signed by the pinned key.
2. The operator sets `HUB_DISPATCH_BLOG_CONTRACT=v3` on the hub, so it sends
   the v3 manifest with the `contract` input.
3. The hub's dispatch for target `blog` points at
   `.github/workflows/hub-projection-v2.yml` on `main`.
