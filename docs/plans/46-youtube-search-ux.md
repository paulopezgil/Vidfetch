# Design — search YouTube from Home (#46)

User-facing design of the feature researched in `46-youtube-search-research.md`.
Scope: what the person sees and does. Implementation notes are at the end.

## 1. Design intent

**Goal:** stop making the user find a URL elsewhere. On Home, they type what they
want and pick it, or paste a link exactly as today — one field, one Enter.

**Hierarchy on the screen:** search field → results (the new content) → the
download/detail card the app already shows → active downloads → everything else
(platforms, history), which steps back while a search is on screen.

**What we do not change:** the detail card, the format menu, the downloads tab,
the player, the offline model. Search is an entry point; the rest of the app is
already the right shape.

## 2. The one decision that shapes the screen

A single field, not a mode switch:

> **"Cerca un vídeo o enganxa un enllaç"**

What happens on submit is decided by what the text *is*:

| Text | Trailing action | Result |
|---|---|---|
| parses as an `http(s)` URL | open-link icon, "Obre l'enllaç" | today's behaviour: the detail card |
| anything else, 2+ characters | search icon, "Cerca" | results list |
| empty | disabled | nothing |

The trailing button's icon and label change with the input, so the user always
knows what Enter will do before pressing it. This keeps the paste flow (the app
supports any yt-dlp site, not just YouTube) and gives the search flow the same
real estate.

## 3. Layout

### 3.1 Home, nothing searched yet (today's screen, one field richer)

```text
┌──────────────────────────────────────────────┐
│  ⌕  Cerca un vídeo o enganxa un enllaç    (→) │
├──────────────────────────────────────────────┤
│                  ┌────┐                      │
│                  │ 🔗 │   Encara no hi ha res │
│                  └────┘   per previsualitzar │
│        Cerca un vídeo a dalt, o enganxa un    │
│        enllaç per revisar-lo abans de baixar  │
├──────────────────────────────────────────────┤
│  Descàrregues actives                        │
│  ▸ Card… ▸ Card…                             │
├──────────────────────────────────────────────┤
│  Plataformes compatibles   [badges]          │
└──────────────────────────────────────────────┘
```

### 3.2 Home with results

```text
┌──────────────────────────────────────────────┐
│  ⌕  daft punk one more time               (→) │
├──────────────────────────────────────────────┤
│  10 resultats                                │
│ ┌──────────────────────────────────────────┐ │
│ │ ▢▢▢  Daft Punk – One More Time (Official │ │
│ │ 16:9  Daft Punk        5:22        (▶)   │ │
│ ├──────────────────────────────────────────┤ │
│ │ ▢▢▢  One More Time (12" Mix)             │ │
│ │       Daft Punk        8:01        (▶)   │ │
│ ├──────────────────────────────────────────┤ │
│ │ ▢▢▢  …                                   │ │
│ └──────────────────────────────────────────┘ │
│  No el trobes? Enganxa'n l'enllaç.           │
├──────────────────────────────────────────────┤
│  Descàrregues actives  (unchanged)           │
└──────────────────────────────────────────────┘
```

The platforms section and the empty state step away while results are shown; the
active downloads stay, because that is the state the user came to check.

### 3.3 Result row anatomy

| Region | Content | Notes |
|---|---|---|
| left | 16:9 thumbnail, 64 px wide, rounded | YouTube's own aspect; a portrait crop would misrepresent it. Placeholder `movie` glyph if missing |
| middle | title (2 lines max, ellipsis), then `channel` | title is `bodyLarge`/`titleSmall` on-surface; channel is `bodySmall` on-surface-variant |
| right | duration, `tabular-nums`, right-aligned | hidden when unknown |
| trailing | play icon button (48 px target) | the preview |

The row itself is a button: tap anywhere except the play button → the detail
card. Two siblings, never a button inside a button.

### 3.4 Detail (unchanged, entered from a row)

Exactly today's card: thumbnail, title, channel, duration, format menu, subtitle
switch, and the download button. The only difference: a "Torna als resultats"
back link above it, so the user can keep browsing without retyping.

### 3.5 Preview (the play button) — in v1

A dialog, `surfaceContainerHigh`, with YouTube's iframe at 16:9 and:

- title + channel above it, a close button top-right;
- one line of copy: "Vista prèvia del reproductor de YouTube. S'atura quan bloqueges la pantalla o tanques l'app." (this is the honest limit — it is not a download);
- "Obre a YouTube" text button, always available;
- if the video refuses embedding: an empty-state inside the dialog — "Aquest vídeo no permet la vista prèvia" + the "Obre a YouTube" button. Never a black rectangle.

Opening the preview pauses the app's own player; closing resumes nothing (the
user decides).

## 4. States and feedback

| State | What the user sees |
|---|---|
| idle, empty field | today's empty state, copy updated to mention search |
| typing, <2 chars | no request; a quiet hint under the field is unnecessary |
| typing, debounce running (500 ms) | previous results stay; a thin linear indicator under the field |
| loading first results | 3 skeleton rows (thumbnail block + two text bars), `aria-busy` on the list |
| results | list + result count in a polite live region; "N resultats" as a small caption |
| no results | inline, not a full-screen empty state: "Cap resultat per a «…»" + "Enganxa'n l'enllaç" hint |
| YouTube refuses or the network drops mid-search | **quiet while it retries.** Up to five attempts over roughly half a minute, growing pauses between them, loading indicator showing, nothing else on screen. Only when the last attempt fails does one calm message appear: "No s'han pogut obtenir cançons de YouTube." with a retry button and the paste hint. The previous results, if any, stay visible underneath throughout |
| a single result is incomplete | degrade, never error: no thumbnail → the placeholder glyph, no duration → nothing shown, no title → "Sense títol" (the wording the app already uses for untitled jobs) |
| offline | the app's existing offline banner says it; the field stays usable for pasting links, and the last results stay visible |
| pasted URL that resolves | today's detail card, with the URL in the field |
| pasted URL that fails | today's error banner under the field |
| a row that is already downloading | its play button is replaced by a compact status chip (`job.queued`/`job.downloading…`/`job.ready`) that links to the downloads section — no double download |
| keyboard focus | rows are tabbable; Enter/Space opens; the play button is a separate stop |

## 5. Accessibility

- The field is the existing `SearchBar` (`role="search"`, labelled input), so
  keyboard, IME and RTL behave as everywhere else in the app.
- Results are a plain `<ul>` of `<li>` elements each holding one open button and
  one play button — no combobox widget, no focus trapping, no arrow-key-only
  navigation that a screen reader cannot discover.
- A `role="status"` region announces "10 resultats per a «…»", "Cap resultat",
  and the rate-limit/offline messages. Debounced typing does not spam it: the
  announcement fires when a *search* completes, not per keystroke.
- Thumbnails are decorative (`alt=""`); the title carries the name.
- Targets: 48 px minimum for both the play button and the row; the row's
  accessible name is the title, the channel and the duration.
- Colour is never the only signal: the already-downloading state is a chip with
  an icon and text.
- Text scales: the row uses a two-line clamp rather than a fixed height, so a
  200 % font does not cut the title.

## 6. Motion

Only two, both explaining state:

- the results list fades in over 120 ms the first time, and never re-animates on
  refine (that would flicker on every keystroke);
- the thin linear indicator under the field while a search is in flight.

No row entrance animation, no layout animation while results are replaced.

## 7. Copy deck

| Key | ca | eu | ar |
|---|---|---|---|
| `search.fieldLabel` | "Cerca un vídeo o enganxa un enllaç" | "Bilatu bideo bat edo itsatsi esteka bat" | "ابحث عن فيديو أو الصق رابطًا" |
| `search.submit` | "Cerca" | "Bilatu" | "بحث" |
| `search.openLink` | "Obre l'enllaç" | "Ireki esteka" | "فتح الرابط" |
| `search.resultCount` | "{count} resultats" | "{count} emaitza" | "{count} نتيجة" |
| `search.resultCountOne` | "1 resultat" | "Emaitza 1" | "نتيجة واحدة" |
| `search.gaveUp` | "No s'han pogut obtenir cançons de YouTube. Torna-ho a provar d'aquí a una estona o enganxa l'enllaç." | "Ezin izan dira YouTube-ko abestiak lortu. Saiatu berriro geroago edo itsatsi esteka." | "تعذّر جلب الأغاني من YouTube. أعد المحاولة بعد قليل أو الصق الرابط." |
| `search.empty` | "Cap resultat per a «{query}»" | "Ez dago emaitzarik «{query}» -(r)entzat" | "لا نتائج لـ «{query}»" |
| `search.emptyHint` | "Enganxa'n l'enllaç si el coneixes." | "Itsatsi esteka ezagutzen baduzu." | "الصق الرابط إن كنت تعرفه." |
| `search.backToResults` | "Torna als resultats" | "Itzuli emaitzetara" | "العودة إلى النتائج" |
| `search.previewNote` | "Vista prèvia del reproductor de YouTube. S'atura quan bloqueges la pantalla o tanques l'app." | "YouTube-ren erreproduzitzailearen aurrebista. Pantaila blokeatzean edo aplikazioa ixten denean gelditzen da." | "معاينة في مشغّل YouTube. تتوقف عند قفل الشاشة أو إغلاق التطبيق." |
| `search.previewBlocked` | "Aquest vídeo no permet la vista prèvia." | "Bideo honek ez du aurrebistarik onartzen." | "هذا الفيديو لا يسمح بالمعاينة." |
| `search.openOnYouTube` | "Obre a YouTube" | "Ireki YouTuben" | "فتح في YouTube" |
| `search.previewAria` | "Reprodueix una vista prèvia de {title}" | "{title} aurrebista erreproduzitu" | "تشغيل معاينة {title}" |
| `search.alreadyDownloading` | "S'està baixant" | "Deskargatzen" | "جارٍ التنزيل" |

The idle empty state reuses `dashboard.emptyTitle`/`emptyBody`, reworded to offer
both search and paste.

**Search has exactly one failure message, and it comes last.** A failed search
retries quietly — five attempts over about half a minute — and only then shows a
single calm line with a retry button. Nothing red, nothing modal, and the paste
box keeps working the whole time. An incomplete result degrades field by field
instead of failing. The paste flow keeps its own existing errors, because that
flow already had them.

## 8. Out of scope for v1 (deliberate)

- Paging past the first 20 results, sorting, filters (duration, upload date).
- Searching for playlists or channels as first-class results (their URLs still
  work when pasted).
- A separate "Search" destination in the navigation: Home is the entry point.
- Inline playback in our own player: a preview is a preview, and extracting
  streams for it would be the download path without the download.
- Keeping a search history.

## 9. Implementation notes (the part I decide)

- Backend: `GET /api/search?q=&limit=` → `{ items: [...] }`, yt-dlp `ytsearchN:`
  behind it (chosen), Data API available as an opt-in provider, a 60 s query
  cache and **no per-user rate cap** (your call). YouTube's own throttling is
  absorbed by the frontend's silent retry, not surfaced as an error.
  Items carry `video_id`, `canonical_id`, `title`, `channel`,
  `duration_seconds`, `thumbnail_url`, `webpage_url`.
- Frontend: `useSearch` (debounce 500 ms, abort in flight, keep last results,
  **quiet retry**: five attempts with growing pauses (about 30 s in total), then
  one calm `search.gaveUp` line with a retry button; the previous results stay
  visible underneath the whole time),
  `SearchResults` (rows + skeletons + captions), `YouTubePreviewDialog`
  (iframe with `origin`, pause our player on open), `Dashboard` wiring the
  smart submit and hiding platforms/empty state while results are present.
- The "already downloading" chip reads `activeJobs` from `DownloadsProvider` and
  matches on `source_url`, no new API.
- Embeds: no `embeddable` flag is available in flat search, so the dialog
  attempts the embed and switches to the blocked state on the player's error
  event (101/150) or after a 3 s failure timeout.
- Thumbnails are hotlinked from `i.ytimg.com` (YouTube's own result URLs, no
  storage, no proxy): the phone talks to Google directly, exactly as it already
  does while downloading.

## 10. Self-audit

| Category | Score | Note |
|---|---|---|
| Task clarity | 2 | one field, one Enter, and the submit affordance says which of the two things will happen |
| Information hierarchy | 2 | results over downloads over platforms; the platforms section yields while searching |
| Component semantics | 2 | search bar, list rows, icon button for preview, dialog for the preview; no chip-as-button, no FAB |
| Token discipline | 2 | only semantic roles (`surface`, `on-surface-variant`, `surface-container-high`, `error-container`) |
| Adaptive behaviour | 2 | single column at every width, by decision: the app is installed on phones, and the column is capped at `max-w-3xl` so a laptop does not stretch it |
| States & feedback | 2 | idle, typing, loading, results, none, quietly retrying, gave-up message, offline, incomplete result, already-downloading, blocked preview |
| Accessibility | 1 | plain list + buttons and a live region, but the row/play-button pairing needs a manual screen-reader pass on iOS Safari before release |
| Expressive restraint | 2 | one fade, one linear indicator |

Nothing scores 0. The one remaining `1` is a real-device screen-reader pass on
the result rows, which no design review can substitute for.

## 11. Decisions (settled)

| Decision | Choice |
|---|---|
| One field vs two modes | **One smart field.** A link opens, anything else searches; the submit button says which before you press it |
| Preview playback | **In v1.** YouTube's own player inside a dialog, labelled as a preview, with an open-on-YouTube escape hatch |
| Thumbnails | **Hotlinked from `i.ytimg.com`.** No storage, no proxy; the phone contacts Google, as it already does to download |
| Wide screens | **Single column everywhere.** Phone-first app; the column is capped so a laptop does not stretch it |
| Paging, sorting, filters | **Not in v1.** The first 20 results |
| Playlist / channel search | **Not in v1.** Pasting those links keeps working |
| Playback in our own player | **Never.** Our player plays what we have downloaded |
| Search source | **yt-dlp.** No Google key, no daily cap. The Data API stays an opt-in provider |
| Results per search | **10** |
| Query in the address bar | **Yes**, like the Library search: back button and reload keep the results |
| Anti-abuse limit | **No per-user cap** (your call). The 60-second query memory stays. Risk accepted: one user could get the server throttled by YouTube, which would also slow downloads — the off switch remains |
| Preview starts | **Plays immediately** when the window opens |
| Search errors | **Quiet until the end.** Five silent attempts over ~30 s, then one calm message ("No s'han pogut obtenir cançons de YouTube…") with retry. Incomplete results degrade field by field |
