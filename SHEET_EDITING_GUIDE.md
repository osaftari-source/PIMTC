# PIMTC Sheet Editing Guide

The website is designed so the webmaster can update routine content from Google Sheets without editing code.

## General rules

- Keep header names unchanged.
- Use `YYYY-MM-DD` for dates.
- Use simple category names consistently, for example `men`, `women`, or `doubles`.
- Use direct image file URLs for photo entries.
- After editing the Sheet, check the Apps Script health endpoint: `?action=health`.

## Controlled values

### Live.status

Allowed values:

- `ongoing`
- `completed`

### Updates.type

Allowed values:

- `text`
- `photo`
- `instagram`
- `youtube`

### Gallery.type

Allowed values:

- `photo`
- `instagram`
- `youtube`

### Events.kind

Allowed values:

- `tournament`
- `friendly`
- `training`

### Standings.qualified

Allowed values:

- `TRUE`
- `FALSE`
- blank

## Upcoming dates (Events tab)

Add a tab named `Events` with these headers in the first row:

`date | until | time | kind | title | note | place`

Example: `2027-01-16 | | 16:00 | friendly | PIMTC and friends | Doubles, bring a partner | PIM Tennis Arena`

- `until` is the last day of an event that takes several days. Leave it blank for one day.
- If you only know the month, type it as `2027-03`. The site shows "Date to be confirmed".
- A place other than PIM Tennis Arena is shown as away.
- Until this tab has a row, the site shows the events in `data/events.json`. After that it shows only the tab, so copy those events over first.
- Select the `date`, `until` and `time` columns and choose **Format > Number > Plain text** first, so the Sheet does not change what you type.
- `until`, `time`, `note` and `place` can stay blank.
- Past dates disappear from the website by themselves.
- The tab only works after the new `apps-script/Code.gs` is deployed once. See `DEPLOY_CHECKLIST.md`.

## Members, court week and past tournaments

These are not in the Sheet. They are in `data/club.json` in the GitHub repo:

- `members`: each group and its number. The site adds up the total.
- `week`: the playing hours, who has which court each day, nights, weekends and the note.
- `tournaments`: tournaments the club has held. Leave `when` or `photo` empty (`""`) if you don't have it yet and the site leaves it out.

## Photo URL rule

For `type = photo`, avoid Google Drive, Google Photos, and OneDrive share pages. They are viewer pages, not direct images. Use a direct image URL or upload images to the GitHub repo under a `media/` folder and use a GitHub Pages URL.

Example:

`https://osaftari-source.github.io/PIMTC/media/photo-name.jpg`


## v16 Static Snapshot Note

The public site now tries to load `data/latest-data.json` first because GitHub Pages serves it faster than Google Apps Script cold starts. Apps Script is still used as a background refresh source, and the older per-tab local JSON files remain as final fallback data.

For v16.0 manual deployment, upload `data/latest-data.json` together with the updated HTML/CSS/JS/service worker files. If you edit the Google Sheet later, the live Apps Script refresh can still update visitors in the background, but the fastest first-load snapshot will only change after `data/latest-data.json` is updated in GitHub.

## Quick health check

After editing the Sheet or uploading a new snapshot, open `#/health`. Correct rows flagged as invalid date, invalid media type, blank required field, bad photo URL, or duplicate rank.


## Live knockout stage (v16.6.0)

The `Schedule` tab supports three optional columns after `team2`:

`round | score | winner`

Recommended values for `round` are `Group Stage`, `Semifinal`, and `Final`. The Live page automatically shows a bracket when at least one semifinal or final row exists. For a completed knockout match, enter the displayed score in `score` and enter the winning pair exactly as written in `team1` or `team2` in `winner`.

The older six-column Schedule layout remains supported. Placeholder names such as `Semifinal 1`, `Semifinal 2`, and `Final` are automatically recognized.


## Doubles rankings

Use the `Doubles` sheet for individual doubles player rankings. This keeps doubles ranking separate from the Men/Women singles ranking sheets. Required headers:

```text
rank | name | partner | pair | wins | losses | mp | gw | gl | diff | points | result | note | photo
```

When a live tournament is completed, set `Live.status` to `completed`, then copy the tournament structure/results into `TournamentRounds`, `Format`, `Standings`, `Playoffs`, and `Results` using category `doubles`.
