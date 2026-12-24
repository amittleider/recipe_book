# Nos Recettes — native application

## Product

An Expo/React Native recipe book for iOS, designed so the same TypeScript code
can later ship on Android. Google Drive is the source of truth and no application
backend is required.

## Architecture

- `App.tsx` owns the small screen-state router.
- `src/auth/googleAuth.ts` is the platform authentication boundary.
- `src/api/drive.ts` owns all Google Drive operations.
- `src/data/recipeStore.ts` is the cache-first read model every screen renders
  from. Screens never call Drive directly.
- `src/search` is the search: `lexicon.ts` is the bilingual food vocabulary and
  `recipeSearch.ts` the matcher. Both are pure TypeScript over the manifest, so
  the whole search runs under `node --test` with no device.
- `src/units` converts measurements on their way to the screen. `units.ts` and
  `density.ts` are data, `scan.ts` finds amounts, `format.ts` rounds them and
  `convert.ts` rewrites a document. Pure TypeScript, like `src/search`.
- `src/storage/preferences.ts` persists the cook's own settings and
  `src/data/settingsStore.ts` is the singleton screens read them from.
- `src/data/mediaStore.ts` owns media *bytes* and transfers; `recipeStore` owns
  the media *list*, which lives in the manifest. The dependency runs one way,
  media store to recipe store.
- `src/storage/recipeCache.ts` persists recipe metadata, bodies and media to files.
- `src/storage/keychain.ts` persists the selected root folder securely.
- `src/ocr/textRecognition.ts` is the platform boundary for reading text out of
  an image, wrapping the local Expo module in `modules/vision-text`.
- `src/import` holds both importers. Everything under `src/import/image` is pure
  TypeScript operating on an `OcrPage`, which is what lets the whole parse run
  under `node --test` with no device.
- `src/screens` contains native React Native screens.
- `src/lib/screenWake.ts` holds the screen awake while the app is in use.
- Recipe format remains one `recipe.md` per Drive subfolder, with photos and
  videos as ordinary files beside it in the same folder.

## Caching

The Drive folder is shared, so the cache must be fast *and* must notice edits
made on someone else's device.

- Reads are answered from cache and are synchronous, so screens paint on the
  first frame. Drive is consulted to revalidate, never to render.
- Freshness comes from Drive's per-file validators (`md5Checksum`, falling back
  to `modifiedTime`), not HTTP ETags. Those fields arrive inside a `files.list`
  response, so two batched queries revalidate the entire cookbook and only
  genuinely changed bodies are downloaded. Conditional GETs would cost one round
  trip per recipe to learn the same thing.
- `listRecipeFiles` folds many folders into one `... in parents or ...` query.
  Never reintroduce a per-folder lookup; that was the original slowness.
- Saves are written through with the validator from the upload response, so a
  device never re-downloads what it just wrote.
- Picking a folder fills the cache behind a progress screen. That one-time cost
  buys an instant app afterwards, including offline.
- Revalidation runs on launch, on foreground, and on pull-to-refresh, throttled
  and de-duplicated in the store.

## Media

Photos and videos live next to `recipe.md` in the recipe's folder, named
`photo-<timestamp>-<suffix>.jpg` at capture. The random suffix is not decoration:
Drive allows duplicate names in one folder, so two phones adding a photo in the
same second would otherwise point one name at two files.

- Order is recorded in `recipe.md` as a `## Photos` section of plain markdown
  image references, **by file name, not by Drive id** — ids change when a file is
  replaced, and a name is something a person can read. `recipeDocument.parse`
  lifts that section into `document.media`, but only when every line in it is an
  image reference; anything else and it stays an ordinary section, written back
  untouched. A recipe with no photos gets no section, so it is stored exactly as
  it was before media existed.
- The first photo is the cover. That is the whole ordering model, and it is why
  reordering in the editor is what chooses the cover shown on the recipe list.
- Reconciliation is forgiving in both directions. A file in the folder that the
  markdown never mentions is still shown, which is what makes dropping a photo in
  from a laptop work; a name with no file behind it is skipped rather than drawn
  broken.
- `listFolderFiles` deliberately does not filter by name: one batched query
  returns `recipe.md` and the folder's media together, so media revalidation
  costs no extra round trip. Never split it back into two queries.
- Capture is local-first. The bytes are written to their final cache path and the
  entry is recorded *before* anything touches the network, so the photo is on
  screen immediately and a photo taken with no signal is never lost. The upload
  queue drains on add, on foreground, and on each sync. A failed upload keeps its
  local copy, which is still the only copy.
- A new recipe has no folder yet, so its photos stage under a `draft:` id and the
  first save hands them to the folder Drive creates.
- Downloads are lazy and tiered, because a shared cookbook on cellular should not
  cost hundreds of megabytes: thumbnails (from Drive's `thumbnailLink`, never
  persisted — they expire in hours) as tiles appear, full images when a recipe is
  opened, and videos only when one is played. Media freshness uses the same
  validator scheme as bodies, via `RecipeMedia.cached`.
- Media is cached in `media/<folderId>/` and `thumbs/`, both *beside* `bodies/`.
  `pruneBodies` deletes every file it does not recognise, so a photo filed under
  `bodies/` would be swept away on the next sync.
- Images are re-encoded to JPEG at 2048px before upload: iOS hands back HEIC,
  which Android cannot display, and a raw phone photo is several megabytes on a
  folder the family syncs to several devices. Videos are passed through.

## Keeping the screen on

A recipe is read between steps, not scrolled continuously, so the phone's own
idle timer expires somewhere in the middle of creaming the butter — with floury
hands, on a counter.

- The screen is held awake for ten minutes past the last touch, not
  indefinitely: a cook who walks away from a finished dish should not come back
  to a phone that has been burning all evening.
- Activity is read from the capture phase of the root view, the one place every
  touch in the app passes through. Declining the responder there leaves the
  gesture itself untouched.
- Touches only move a timestamp; the countdown re-arms itself from it when it
  fires. A scroll reports a touch continuously, and restarting a timer on each
  one buys nothing.
- Returning to the app counts as activity, so unlocking the phone mid-recipe
  gives the full window back without a tap. iOS restores its own idle timer
  whenever the app leaves the foreground, so the lock is never a phone left
  awake in a pocket.

## Searching

A cook with chicken in the fridge wants every chicken recipe, and this folder is
shared by a French family and an American one — so « Poulet basquaise » has to
answer to "chicken" and "Chicken pot pie" to « poulet ». Titles, tags and
ingredients are all searched, in both languages at once.

- Translation is a lexicon, not a model and not an API. The app renders from
  cache and works offline, a cookbook's vocabulary is small and closed, and a
  wrong entry costs a recipe the cook scrolls past rather than a bad recipe in a
  shared folder. A concept is a bag of equivalent words with **no language
  attached to any of them**: a third language lengthens the bags and changes
  nothing else.
- Ingredients ride in the manifest, parsed on sync like tags. The list screen is
  answered from the manifest alone, and reading three hundred bodies off the disk
  between two keystrokes is not something a search field can do. An entry cached
  before the field existed is backfilled from the body already on disk, so nothing
  is re-downloaded.
- `parseIngredients` takes a section headed « Ingrédients » entirely, and
  elsewhere reads a *bullet* as an ingredient and a numbered line as a step. That
  typographic rule — the same one the photographed-page parser leans on — is what
  catches a recipe whose list is split into « Pour la pâte » and « Pour la
  garniture » and never says "ingrédients" anywhere.
- Words are compared by a fold that is deliberately not a stemmer: its only job
  is that a word and its plural land on one key in either language. Correctness
  there is *symmetry*, not grammar. The length guards matter — stripping a
  trailing "e" from a four-letter word makes « aile » and « ail » the same word,
  and garlic starts turning up chicken wings.
- A typed word matches as a **prefix**, because it is probably half-finished; a
  word the *lexicon* supplied matches **whole words only**, because it was never
  typed. That asymmetry is the whole of the matching rules. It is why "garlic"
  cannot reach « ailes » and "apple" can never reach a potato, while typing
  « ail » or « pomme » still reaches both — the cook may be on their way there.
- Phrases whose head word names a different food (« pomme de terre »,
  « chou-fleur », « levure chimique », "bell pepper") are welded into one word
  before anything is matched, which takes the head word out of circulation. Only
  those: « crème fraîche » really is a cream, and folding it would cost recall for
  nothing. Every folded phrase must still be named by some concept, or the fold
  has made a food unsearchable rather than unambiguous — there is a test for it.
- A half-typed word is translated only when every term it could still become
  means one thing. "Poul" can only be « poulet » or "poultry", so the English
  recipes appear before the last letter; "poi" could be six different foods, and
  is answered with silence rather than with all of them.
- Results come back in three tiers — title, tag, ingredient — because an
  ingredient search routinely returns twenty recipes and the one *named* after
  the query is the better answer. Within a tier the cookbook's own alphabetical
  order is kept, so nothing reshuffles under the finger.
- A row found by an ingredient shows which one, in place of its tags. Searching
  across languages means a recipe can match on a word that appears nowhere the
  cook can see, and « Tian provençal » turning up under "zucchini" reads as a bug
  until the row shows the courgettes.
- False friends are handled by belonging to both concepts rather than by being
  left out: « prune » is a plum in French and a dried one in English, « raisin » a
  grape and a dried one. Either way the recipe the cook meant is in the results.
  A test pins the complete list of names shared by two concepts, so an accidental
  collision cannot be added quietly.
- Deliberately absent: tea. « Thé » folds to "the", which is in every English
  recipe ever written, so that one pair would make a query match the whole
  cookbook. Deliberately out of scope: the method text. Indexing it would make
  "chicken" match a recipe that merely says to serve the thing with some.

## Measuring

The folder holds recipes in both systems — the French ones in grams, the
American ones in cups — and the cook should not have to think about which a
recipe came in.

- Conversion happens **on the way to the screen, never into the file**. The
  folder is shared between a family that cooks in grams and one that cooks in
  cups, so rewriting `recipe.md` would convert the other family's cookbook out
  from under them and bake a rounding error into a shared file permanently. A
  wrong conversion therefore costs a glance, which is the same bargain the
  importers strike by stopping at a filled-in editor. The editor itself always
  shows the text as stored.
- No recipe is classified. Every measurement carries its own unit and converts
  independently, so a recipe that mixes both just converts both, and a unit
  already in the cook's system is left exactly as written. That last point is
  what `changed` reports and why the French spoons are filed as **metric** units:
  a « cuillère à soupe » is defined as 15 ml where a tablespoon is 14.79, so
  calling it imperial would "convert" a French recipe into what it already said.
- The matcher is **one regex generated from the unit table**, longest spelling
  first, rather than a set of hand-written ones — the thing maintained is
  vocabulary. Spellings are written unaccented and the generator expands the
  vowels, because folding the *text* with `searchKey` would renumber every
  character after an accent and the spans would no longer point anywhere.
- Refusing is half the job. A number with no unit is a count of eggs or a step
  number; time is the same in both systems; a URL is masked before matching so a
  path like `/350f-oven` is not an oven. Deliberately excluded, for the same
  reason the lexicon has no tea: bare `t` and `T`, which differ only by case and
  cost a factor of three on the salt; spelled-out « quart », which in French is a
  quarter; and bare `c`, because « 2 c. de farine » is a spoonful of flour.
- The hard part is the rounding, not the matching. `250 ml → 8.45 fl oz` is worse
  than no conversion at all, because it is both unusable and confident. Metric
  lands on the gram and millilitre steps a scale and a jug actually offer and
  imperial on the fractions a measuring cup is marked with, and the grids are
  chosen so the canonical values fall out on their own — a teaspoon comes back as
  5 ml rather than 4.93, and the whole Fahrenheit baking ladder lands on its
  conventional Celsius partner. `format.test.ts` is what pins those grids, so a
  threshold nudged to rescue one line must keep the rest of the table passing.
- Dry goods cross from volume to mass through a density table, because an
  imperial recipe measures flour by the cup and a metric one weighs it, and
  `2 cups flour → 480 ml` is a measurement nobody has ever taken. **Membership in
  that table is itself the signal**: it holds only what a metric cook weighs, so
  liquids and the things that come by the spoonful everywhere are absent and fall
  through to an honest volume-to-volume conversion. No entry needs a flag.
- The food is read from the **four words after the amount**, not from the line.
  An ingredient names its food right after the quantity, and a longer window is
  actively harmful: "add 1 cup of milk to the flour" would otherwise weigh the
  milk as flour.
- The density table keeps its own spellings instead of reusing `lexicon.ts`. The
  lexicon's bags are equivalence classes built for recall, so « crème » and
  « crème fraîche » are one concept there — right for finding a recipe, wrong for
  a density.
- `9x13 inch` is a pan and converts as a pair, but « 2 x 400 g » is two tins and
  the 2 is a count, so a non-length pair gives up its first number rather than
  converting it. A bare degree is resolved by how hot it is, since no oven bakes
  at 180 °F and none at 350 °C.
- Conversion runs over the parsed document inside the view's existing memo, not
  inside `inlineText`: one pass per recipe memoises where a per-line transform
  would run for every line on every frame, and it reaches the free-text sections
  and the bullet items through the same code.
- Deliberately out of scope: the search still matches the text as stored, so
  "250 g" will not find a recipe written in cups. Scaling a recipe up or down is
  a different feature.

## Importing a recipe

Two ways in, one destination: both importers produce an `ImportedRecipe`, hand it
to `toDocument`, and stop at a filled-in editor. Neither ever writes to Drive.
That is what makes a parser that is right most of the time good enough — a miss
costs the cook a few taps rather than putting a bad recipe in a shared folder.

- From a link, `src/import/structuredData.ts` reads the page's `schema.org/Recipe`
  data. Exact where it works, and it needs no model.
- From a photograph, the page is flattened first and Apple Vision then reads it,
  and `src/import/image` puts the recipe back together. Photographing goes
  through `VNDocumentCameraViewController`, the system scanner, which finds the
  page edges live and corrects the shot before we see it; a picture already in
  the library goes through `DocumentImage`, which does the same job after the
  fact with `VNDetectDocumentSegmentationRequest`, `CIPerspectiveCorrection` and
  `CIDocumentEnhancer`. `DocumentImage.swift` is compiled into both the app and
  the fixture recorder, so a fixture cannot be testing a different pipeline. The engine is Vision rather than a cross-platform
  package because it is markedly better on French printed type, has some chance
  at handwriting, and — decisively — runs on a Mac over a saved photo, so
  `scripts/ocr/fixture.sh` records test fixtures from the very engine the phone
  uses. Android would add an ML Kit branch inside `textRecognition.ts` and
  change nothing else.

The parser's rules are typographic rather than positional, because "ingredients
are on the right" is true of one book and false of the next:

- The page is put the right way up before anything reads its layout. A cookbook
  spread is wider than it is tall, so the phone gets turned and the text runs up
  the frame; Vision reads that well but not perfectly, and a page found to be
  sideways is rotated and read *again* — coordinates can be rotated after the
  fact, but text never recognised cannot be recovered. A cheap `.fast` probe to
  find the orientation does not work: on a sideways page `.fast` returns nothing
  at all.
- Residual tilt is levelled from the angle of the text lines themselves rather
  than the paper's corners — a curved spine bows every line by a different
  amount, which no four-corner correction can undo.
- Columns are found next. OCR reports a two-column page in roughly raster order,
  so the columns arrive interleaved and sorting by `y` alone yields alternating
  stripes of method and ingredients. The gutter is swept for and measured **in
  characters**: a real photograph narrows the gutter, and a threshold in page
  widths rejected a perfectly clean one, collapsing the page to a single column.
- Size is measured as **average character advance**, never box height. Vision
  fits each box to the glyphs in it, so a line with no descenders comes back
  half again shorter in the very same font.
- Blocks break where the leading changes against a **local** window, not the
  column average. One column routinely holds two leadings, and a single
  threshold either shatters a large-type title or welds the body onto it.
- A line break inside a block is wrapping, not meaning. A new ingredient starts
  at a bullet, failing that at an indent, failing both at a new line.
- A bullet is a *mark followed by a space*, not a character from a list this
  codebase knows. One book sets its steps with `❖`, which Vision reads as `→`,
  `«` or `¿` depending on how the ink caught the light; matching glyphs finds
  some of a page's steps and welds the rest onto their neighbours.
- Which edge a list is aligned on is measured, never assumed. Indentation marks
  a continuation only on a list set flush left; on a right-aligned list every
  line begins somewhere different, and reading those offsets as indentation
  folds seventeen ingredients into two.
- A page that marked its own steps has said where they begin, so they are not
  cut further at sentence boundaries. Sentences are consulted only when the page
  offers nothing of its own.
- A heading starts a list and its absence continues the one above. Blocks with no
  heading are merged as *lines*, before items are read from them, because a list
  broken across blocks is usually broken mid-item.
- No document may carry two sections of one name. `toDocument` folds them, so no
  caller can emit a recipe whose sections cannot be told apart.
- Nothing is discarded. Text that matches nothing becomes a closing `Notes`
  section, because an ingredient lost to an over-eager filter is far worse than
  a line the cook deletes.

## Testing

`npm test` runs the suite on Node's built-in runner — no jest, no vitest, no
transform. `scripts/tsResolve.mjs` teaches Node the extensionless imports Metro
resolves; Node strips the types itself. Node's stripper cannot handle
constructor parameter properties, which is why `ImportError` declares its field
explicitly.

Fixtures in `src/import/image/fixtures` are real Vision output over real images,
and the images live beside them in `fixtures/pages` so every fixture can be
re-recorded with `npm run ocr:fixtures`. Do that after any change under
`modules/vision-text/ios`: a suite passing against stale fixtures is testing a
pipeline that no longer exists. Fixtures are never hand-written — invented OCR
is always tidier than the real thing and would certify a parser that cannot cope.

The corpus deliberately differs in language, column count, bulleting, print
versus handwriting, camera angle and orientation, and a set of invariants runs
over *every* page — so a threshold nudged to rescue one must keep the others
passing. A page marked `hard` records **floors** rather than expectations: they
may rise freely and must never fall, so a page read badly today can only get
better. See `fixtures/README.md`.

The `real-*` pages are photographs the cook actually took, and they earn their
place: every one of them has broken something no rendered page did.

Authentication must use the native Google SDK. Never persist access tokens in
AsyncStorage, local files, or application state beyond the current process. On
iOS the SDK persists its durable sign-in credential in Keychain and refreshes
access tokens as needed. SecureStore is used for application-owned persistent
metadata.

The app requests full Google Drive access because the native folder browser must
find an existing folder shared by another user. If a future native Picker or a
backend-mediated sharing workflow is introduced, reconsider the narrower
`drive.file` scope.

## Visual direction

- Warm cookbook feel rather than productivity software.
- Off-white `#FAFAF7`, near-black `#1A1A18`, subtle `#E5E5E0` borders.
- Georgia for recipe headings and system fonts for controls.
- Mobile-first, with generous whitespace and native touch targets.

## Verification

Run `npm run typecheck` after changes. Native Google Sign-In, the camera, the
gallery and video playback all require a development build (`npm run ios`), so
none of them can be tested in Expo Go.
