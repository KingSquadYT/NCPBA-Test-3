# NCPBA league site

## Deploy on Render
1. Unzip, then upload the contents of this folder to a new GitHub repository (`render.yaml` must be at the top level).
2. In Render choose New > Blueprint and select the repository.
3. When asked, set `ADMIN_CODE` to a long private passphrase. Deploy.

Render's free database expires (30 days at time of writing). For lasting data, use a paid database or Supabase: set `DATABASE_URL` to Supabase's session pooler string and add `PGSSL=true`.

## Run locally
`npm install`, set `DATABASE_URL`, `ADMIN_CODE`, `SESSION_SECRET`, then `npm start`. `npm test` checks the importer.

## Weekly workflow
Admin Mode > conferences, teams, players, games. After a game: import > choose game > upload JSON > preview > confirm.

Editing a player's stat line adjusts the game score by the change in points. Standings count conference and nonconference games, ranked by win percentage then point differential.

## Not built yet
Playoff brackets, championships, awards, rules page, separate conference/division/college pages, calendar views, leaderboard filters and column sorting, user accounts and favorites, multiple admins, rich text and image uploads (images are links), site-wide branding editor, one-click rollback.
