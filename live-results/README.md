# Live results for One Point Slam

`worker.js` runs on Cloudflare as the Worker `pimtc-slam-live`. It keeps one draw: the player names, the drawn order and the points played. Anyone can read it. Saving needs the organiser code, which is the Worker's secret `ORGANISER_CODE` and is not in this repository.

- Binding: Durable Object `RESULTS`, class `Results` (SQLite storage).
- The page reads the Worker's address from `slam/config.js`. If that is empty, the bracket works on the organiser's device only.
- To change the organiser code: Cloudflare dashboard, Workers & Pages, `pimtc-slam-live`, Settings, Variables and Secrets.
- To remove everything after the event: empty the address in `slam/config.js`, then delete the Worker.
