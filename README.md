# Companion

Private video companion: LemonSlice avatar for the face, LiveKit for the call, and a swappable brain
(GPT-Live, Grok Voice, or Venice Uncensored), picked on the start screen.

- `agent/` runs on LiveKit Cloud. It's deployed by `.github/workflows/deploy-agent.yml` on every push that changes it.
- Everything else is the web page, hosted on Vercel.

## Change her personality
Edit `agent/src/persona.md` on GitHub and commit. The agent redeploys by itself (about 5 minutes).

## Change her face
Upload a photo named `avatar.jpg` into the `public/` folder. Vercel picks it up on the next deploy.
Must be a fictional, clearly adult person.

## Settings
GitHub repo secrets (Settings → Secrets and variables → Actions):
`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LEMONSLICE_API_KEY`, optional `VENICE_API_KEY`.

Vercel environment variables:
`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `APP_PASSWORD`.

Calls hang up after 5 minutes of silence so they don't burn paid minutes
(`USER_AWAY_TIMEOUT` / `AVATAR_IDLE_TIMEOUT`, in seconds, to change).
