# Changelog

## pimtc-v17.6.1: One Point Slam among the past tournaments
- The Tournaments page lists One Point Slam first, with the champion, the runner-up and a link to the bracket. An entry in `data/club.json` can now have `champion`, `runnerUp`, `link` and `linkText`.

## pimtc-v17.6.0: One Point Slam as it was played, with one chance
- There was no time for the Redemption Draw on the night. The page shows the Main Draw only, and its winner is the champion. The saved results are unchanged.
- `SLAM_ONE_CHANCE` in `slam/config.js` switches between this and double elimination.

## pimtc-v17.5.1: latest start time for One Point Slam
- Under the draw button, the organiser sees the latest time for the first match so that the Grand Final can start at 21.00 (before: the time per point). It assumes 2 minutes per point.

## pimtc-v17.5.0: what guests see before the One Point Slam draw
- A notice says that live results start after the draw at 20.00, and the players registered so far are listed below it. Both update by themselves. The big screen shows the same.
- "Live results" only appears once there is a draw.

## pimtc-v17.4.2: BBQ time on the One Point Slam event
- The event entry says "With a BBQ from 20:00" (before: "Followed by a BBQ with the families").

## pimtc-v17.4.1: One Point Slam rundown matches the poster
- The rundown on the `slam/` page starts with registration at 19.00 and ends with the Grand Final at 21.00. The BBQ runs from 20.00 alongside the matches.

## pimtc-v17.4.0: One Point Slam for up to 32 players
- The draw takes 4 to 32 players (before: 20). With 17 to 31 players some get a bye in the first round; with 16 or 32 nobody does.
- On the big screen, finished rounds make room for the next ones, and a Main Draw with more than 8 first matches is shown in two halves.
- `live-results/worker.js` accepts 32 players. The `slam/` page is now fetched newest first, with the saved copy when offline or slow.

## pimtc-v17.3.2: One Point Slam Grand Final court
- The page says that the Grand Final is on Lapangan 1.

## pimtc-v17.3.1: One Point Slam on two courts
- The Main Draw is on Lapangan 1 and the Redemption Draw on Lapangan 2. The page shows the match on each court at the same time, and the organiser can press either winner.
- The big screen shows the two brackets in turn. The time per point now counts both courts.

## pimtc-v17.3.0: One Point Slam bracket and live results
- New page `slam/` for One Point Slam, Second Chance Edition (1 January 2027): 4 to 20 players, a random draw, the Main Draw, the Redemption Draw and the Grand Final, in Indonesian or English.
- The organiser presses the winner's name after each point. The page moves both players to the right match, and any result can be undone or changed. Results stay on the organiser's device and keep working without internet.
- Guests see the results live on their own phones, a few seconds after each point. Only someone with the organiser code can change them. The results are stored by `live-results/worker.js` on Cloudflare.
- "Layar besar" (or `slam/#layar`) shows the match, the next ones and the bracket on a TV or projector.
- Links to it in the menu, the page links and the event on Home and Schedule. Events in `data/events.json` can have a `link` to a page of the site and a `linkText`.

## pimtc-v17.2.3: Calmer scrolling on computers
- On Home, one trackpad flick or turn of the mouse wheel moves one scene at a steady pace, however hard it is. Before, one flick could pass three scenes.
- Lists taller than the screen still scroll freely. The keyboard and the scrollbar work as before.

## pimtc-v17.2.2: Small fixes in the 3D court
- On phones, the Lapangan views no longer start behind the fence.

## pimtc-v17.2.1: Clubhouse roof in the 3D court
- The clubhouse now has its real roof shape: a grey tiled roof, hipped at both ends, on a flat roof with a low raised edge.

## pimtc-v17.2.0: The court in 3D
- New page `arena/`: a 3D model of PIM Tennis Arena as it is today, with Lapangan 1, 2 and 3, the clubhouse, the futsal court, the stands and the parking area. Visitors can turn it around, jump to each court, or walk through it, by day, at sunrise or under the lights.
- Links to it: "See it in 3D" under "Come and play" on Home and on Contact, and "The court in 3D" in the menu and page links.
- The 3D files (about 9 MB) load only when someone opens that page, and are kept on the device until the next version.

## pimtc-v17.1.0: Calmer Home, members and the court week
- Calmer look on every page: smaller, lighter text, thin lines, and one object with one short message per screen on Home.
- Visitors can drag the ball to spin it and tap it to bounce it. Swiping up and down still scrolls the page.
- Home now shows the members (total, then Karyawan, Karyawati and PIKA), the upcoming dates, "Come and play" and the weekly court schedule with today marked. The champions, top five, title matches, posters and player photos are no longer on Home.
- The Tournaments page starts with the tournaments the club has held and their winners.
- Page links come in two groups, "For members" and "About the club", on every page and in the menu.
- A solid bar sits behind the Menu button once text can scroll under it.
- Events can last several days (`until`) or have only a month (`2027-03`), and say whether they are at our court or away.
- New file `data/club.json` holds the member numbers, the court week and the past tournaments. `data/events.json` holds the upcoming events until the Sheet's `Events` tab has a row.
- Fresh Sheet data is no longer replaced by the saved copy when the Sheet answers first.
- Apps Script: `events` now also returns `until`. Redeploy `apps-script/Code.gs` to use it. Everything else works without redeploying.

## pimtc-v17.0.3: One swipe, one section
- On phones, each swipe on Home stops at the next section, however hard the swipe. Long lists still scroll freely.
- Removed the dark strip at the bottom of the screen when the address bar hides.

## pimtc-v17.0.2: Camera focus
- On Home, the court and net go out of focus when the ball is close to the camera and sharpen as it moves away.

## pimtc-v17.0.1: No install message
- Removed the "Install PIMTC" message. The site still works offline.

## pimtc-v17.0.0: New website
- New design from scratch: navy evening, blue court, yellow ball, gold only for the crest and champions. Besley headings and Figtree text.
- Home is one long scroll. A 3D tennis ball crosses the net, bounces through the club's numbers and lands on a court that opens to show the champions. Links to the other pages are at the bottom.
- A court closes and opens between pages. Visitors who ask their device for less motion get the same content without the animation.
- New Schedule page and "Next on court" section, filled from a new optional `Events` tab. Each date has an "Add to calendar" link, and past dates disappear by themselves.
- Men, Women and Doubles share one Rankings page, and Inquiry is now called Contact. All old links still work.
- Tabs are part of the address, for example `#/results?tab=women`.
- The red Live button appears only while a tournament has the status `ongoing`.
- Home works out the champions and title matches from the Playoffs and Standings tabs.
- Fixed the stray "Title Tournament" and "Venue Tournament" tabs on the Tournaments page.
- Added lighter copies of the club photos in `media/small`. The originals and the Google Sheet links are unchanged.
- New link preview image.
- Apps Script: new `events` action. Redeploy `apps-script/Code.gs` to use the `Events` tab. Everything else works without redeploying.
- Bumped footer version to `pimtc-v17.0.0` and service worker cache to `pimtc-v17-0-0`.

## pimtc-v16.7.1 — Individual Doubles Player Rankings
- Changed Doubles Rankings from pair-based ranking to individual player ranking.
- Each doubles player is listed separately, with partner/pair context retained.
- Rankings are generated from the completed doubles tournament results, including group stage, semifinals, and final.
- Updated local JSON snapshot and static fallback data from the latest backend workbook.
- Bumped footer version to `pimtc-v16.7.1` and service worker cache to `pimtc-v16-7-1`.

## pimtc-v16.7.0 — Completed Doubles Tournament Archive

- Marked the Live tournament as completed so the public Live page no longer shows the finished doubles event as active.
- Added an inactive Live state with links to Tournament Archive, Results, and Doubles Rankings.
- Added a separate Doubles Rankings page (`#/doubles`) so pair ranking is kept separate from Men/Women singles rankings.
- Added a Doubles category to Tournaments and Results archive data.
- Added static `data/doubles.json` and included it in the snapshot/service worker cache.
- Updated Apps Script backend to support a new `Doubles` sheet/action.
- Added Doubles to the main navigation and footer.

## pimtc-v16.6.0 — Live Knockout Stage
- Added a dedicated **Bracket** phase to the Live page for two semifinals followed by the final.
- Added a fourth sticky Live sub-navigation button: **Bracket**. It appears only when knockout matches exist.
- Added backward-compatible optional `round`, `score`, and `winner` fields to the Schedule data model. Existing six-column Schedule sheets still load normally.
- The bracket can infer `Semifinal` / `Final` from placeholder labels such as `Semifinal 1`, `Semifinal 2`, and `Final`, so it works immediately with the current tournament data.
- Added winner and score presentation when those fields are populated.
- Added a dynamic `Current Phase` indicator in the Live hero metadata.
- Bumped footer version to `pimtc-v16.6.0` and service worker cache to `pimtc-v16-6-0`.

## pimtc-v16.5.1 — Update Feed Width Polish
- Expanded regular (non-latest) Live update captions on desktop so older updates use the available content width.
- Kept mobile update layout unchanged.
- Bumped footer version to `pimtc-v16.5.1` and service worker cache to `pimtc-v16-5-1`.

## pimtc-v16.5.0 — Social / WhatsApp Preview Polish
- Added a branded 1200 × 630 social preview image at `media/social-preview.png`.
- Updated Open Graph and Twitter Card metadata for clearer WhatsApp/social sharing.
- Changed Twitter card type to `summary_large_image` and added explicit OG image dimensions.
- Updated static description text to emphasize live tournament updates, rankings, schedules, results, and gallery.
- Bumped footer version to `pimtc-v16.5.0` and service worker cache to `pimtc-v16-5-0`.

## pimtc-v16.4.4 — Remove Duplicate Schedule Focus
- Removed the duplicate “Schedule Focus” summary card from the Live schedule section.
- Kept the top Next Match spotlight and the NEXT badge in the schedule row as the primary next-match cues.
- Bumped footer version to `pimtc-v16.4.4` and service worker cache to `pimtc-v16-4-4`.

## pimtc-v16.4.3 — Live Schedule Polish

- Improved the Live schedule section with a clearer schedule summary.
- Highlighted the next upcoming match directly inside the schedule table.
- Split schedule display into upcoming matches and a collapsed Earlier schedule section.
- Added better empty state behavior when no upcoming match is listed.
- Kept mobile schedule cards and Live sticky sub-nav behavior from v16.4.2.
- Bumped footer version to `pimtc-v16.4.3` and service worker cache to `pimtc-v16-4-3`.

## pimtc-v16.4.1 — Desktop Width Polish

- Expanded Home hero text width on desktop so the copy uses the available page width better.
- Expanded Live hero description width on desktop while keeping mobile layout unchanged.
- Expanded latest update caption width on desktop so long match summaries do not look unnecessarily narrow.
- Bumped footer version to `pimtc-v16.4.1` and service worker cache to `pimtc-v16-4-1`.

## pimtc-v16.4.0 — Live UX Polish + Tournament Stats Alignment

- Added a public-friendly Next Match spotlight card on the Live page.
- Highlighted the most recent Live update with a stronger card treatment and Latest badge.
- Kept Live Google Sheet refresh behavior from v16.1.1 while keeping technical data source/timestamp hidden from the public Live page.
- Changed Home page season stat from 2025 to 2026.
- Centered tournament format stats so 1 Set / Games / Tiebreak align visually under the player count for both Men and Women tournament tabs.
- Bumped footer version to `pimtc-v16.4.0` and service worker cache to `pimtc-v16-4-0`.


## v16.1.3 — Hide Live Refreshed Timestamp
- Removed the visible `Data refreshed` timestamp from the public Live hero.
- Kept Live's faster 30-second Google Sheet refresh behavior.
- Moved the Live refreshed timestamp into `#/health` under the Live page data source card.
- Bumped footer version to `pimtc-v16.1.3` and service worker cache to `pimtc-v16-1-3`.

# Changelog

## pimtc-v16.1.2 — Live Source Indicator Relocation
- Hid the Live page data-source indicator from the public Live hero.
- Moved Live page data-source visibility into the hidden `#/health` webmaster page.
- `#/health` now checks the Live Google Sheet bundle and shows whether Live data is from Latest Google Sheet, Cached Google Sheet, GitHub snapshot, or local fallback.
- Bumped visible app version to `pimtc-v16.1.2` and service worker cache to `pimtc-v16-1-2`.

## v16.1.1 — Live Google Sheet Refresh + Data Source Indicator
- Live page now refreshes directly from Google Sheet immediately after the fast snapshot render.
- Live page then checks Google Sheet again every 30 seconds while the user stays on Live.
- Added a visible Live data source indicator: Latest Google Sheet, Cached Google Sheet, GitHub snapshot, or Local fallback.
- Live refresh updates only the Live content areas, avoiding the blue-background full-page flash.
- Bumped visible app version to `pimtc-v16.1.1` and service worker cache to `pimtc-v16-1-1`.

## pimtc-v16.1.0 — Webmaster Health Page
- Added hidden `#/health` route for webmaster data checks.
- Checks static snapshot version/timestamp, Apps Script health endpoint, missing snapshot keys, required fields, invalid dates, media type/url problems, duplicate ranks, and schedule/update issues.
- Bumped visible footer version and service worker cache to `pimtc-v16.1.0`.


## pimtc-v16.0.1 — Background Refresh Stability Fix
- Prevented Apps Script background refresh from fully re-rendering the current page after static snapshot load.
- Fixes the Live page flashing/jumping back to the dark-blue hero/background when Sheet data catches up.
- Fresh background data is still cached and used on the next refresh/navigation.
- Bumped visible footer version and service worker cache to `pimtc-v16.0.1`.

## pimtc-v16.0.0 — Static Data Snapshot Loader
- Added `data/latest-data.json` as a fast GitHub-hosted public data snapshot.
- Updated the data layer so pages render from the static snapshot first, then refresh from Apps Script in the background.
- Preserved the existing fallback chain: snapshot → Apps Script/background refresh → local JSON fallback.
- Data refreshed labels now use the snapshot `publishedAt` timestamp when snapshot data is shown.
- Updated cache-busting, visible footer version, and service worker cache to `pimtc-v16.0.0`.

## pimtc-v15.2.7 — Persistent Sticky Live Sub-nav Fix
- Replaced the constrained native sticky Live sub-nav with a JS-pinned behavior that stays visible through Standings, Schedule, and Updates.
- Added a same-height placeholder only when pinned so the page does not jump while avoiding the previous large visual gap.
- Calculates the fixed top position from the actual site header position.
- Updated visible footer version and service worker cache to `pimtc-v15.2.7`.


## v15.2.3 — Live Sub-nav Sticky Cache-Bust Fix

- Added a stronger CSS override so the Live `Standings / Schedule / Updates` sub-nav behaves as normal page content and scrolls away with the page.
- Added query-string cache busting to `index.html` for `css/style.css` and `js/app.js` so browsers/service workers do not keep serving older sticky CSS.
- Bumped service worker cache to `pimtc-v15-2-3`.

# Changelog

## v15.2.4 — Live Sub-Nav Sticky Clarification Fix
- Restored the Live Standings / Schedule / Updates controls as a sticky bar so the buttons stay visible and move with the user while scrolling.
- Positioned the sticky Live sub-nav below the main site header on desktop and mobile.
- Updated section-scroll offset so tapped sections are not hidden behind the header/sub-nav.
- Bumped service worker cache to `pimtc-v15-2-4`.

## v15.2.2 — Live Sub-Nav Scroll Action Fix
- Changed the Live section navigation controls from same-route links to buttons so they no longer fight the hash-based router.
- Added delegated click handling that is active immediately after page load, even while Live data is still fetching.
- Added header-offset scrolling so Standings / Schedule / Updates moves the page to the correct section instead of appearing to do nothing behind the sticky main header.

## pimtc-v15.2.1

- Fixed Live section navigation so `Standings / Schedule / Updates` scrolls normally with the page on both desktop and mobile.
- Removed sticky positioning and blur treatment from the Live sub-navigation.
- Bumped service worker cache to `pimtc-v15-2-1`.

## v15.2 — Mobile Subnav & Cold-Load Perception Fix
- On mobile, Live section sub-navigation now scrolls normally with the page instead of sticking to the viewport.
- Added Apps Script preconnect/dns-prefetch hints.
- Added quick local-data fallback if the Apps Script bundle is slow on a cold first load, then refreshes the current route when live Sheet data arrives.
- Bumped service worker cache to `pimtc-v15-2`.

## v15.1 — Mobile Standings Overflow Fix
- Fixed mobile standings tables forcing the page wider than the phone viewport.
- Added grid/item min-width guards so the table scroll container owns horizontal overflow.
- Bumped service worker cache to `pimtc-v15-1` so the CSS update is picked up after deploy.

## pimtc-v15

- Added short-lived persistent browser cache for Sheet/API data using `localStorage`.
- Added Live page data refreshed timestamp.
- Added sticky Live section navigation and collapsible Live sections.
- Improved mobile schedule layout with card-style rows.
- Added table captions, scoped table headers, and mobile table scroll hints.
- Added ARIA tab semantics and keyboard arrow navigation for tournament/result category tabs.
- Improved mobile menu accessibility: `aria-controls`, dynamic label, Escape close, and focus handling.
- Added route focus management so screen-reader/keyboard users land on the new page heading.
- Replaced inactive Inquiry form with an Instagram contact CTA so messages are not accidentally lost.
- Added SEO/Open Graph metadata, static fallback content, `robots.txt`, and `sitemap.xml`.
- Added Apps Script data normalization helpers and `?action=health` validation endpoint.
- Bumped service worker cache to `pimtc-v15` and added runtime media caching.
- Added deploy and Sheet editing guides.

## pimtc-v15.2.5 — Robust Sticky Live Sub-Nav + Visible Version

- Reworked the Live Standings / Schedule / Updates sub-nav so it follows the user while scrolling by pinning under the main site header after the nav reaches the top of the viewport.
- Added a layout placeholder while the sub-nav is pinned, preventing content jump.
- Made the footer version easier to see: `Version pimtc-v15.2.5`.
- Added cache-busting for `css/style.css` and `js/app.js` in `index.html`.
- Bumped the service worker cache to `pimtc-v15-2-5`.

## v15.2.6 — Sticky Sub-nav Gap Fix
- Replaced the JS fixed-position Live sub-nav pinning with native CSS sticky behavior.
- Removed the placeholder/fixed-position layout that caused a visible vertical gap above the sub-nav on some browsers.
- Bumped visible footer version to `pimtc-v15.2.6` and service worker cache to `pimtc-v15-2-6`.
