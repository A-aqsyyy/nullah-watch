# NullahWatch

**Report a blocked drain before the rain does.**

Live demo: [PASTE_YOUR_VERCEL_LINK](https://nullah-watch.vercel.app/)

## The problem

Blocked drains can turn heavy rain into flooded streets. City teams need to know which drain to clean first, and residents need an easy way to tell them.

## The solution

1. A resident takes a photo of a drain and shares the location.
2. AI rates the blockage, names the waste type, explains what it sees and suggests an action.
3. The rain forecast for the next 3 days is added to get a risk score.
4. A map and a ranked list show which drain to clean first.

## Features

- Three-step report form with photo preview
- Area name filled in from the location
- AI photo analysis
- Risk levels: High, Medium, Low
- Forecast and risk refreshed when the map page is opened
- "Mark as cleaned", protected by a team code

## How the risk score works

    risk = blockage x (0.6 + 0.4 x min(rain / 50 mm, 1))

`blockage` is 0 to 100 from the AI and `rain` is the 3-day forecast total. A blocked drain matters even in dry weather, and becomes more urgent as more rain is expected. High is 50 or more, Medium is 25 to 49, Low is under 25.

This formula is our own first estimate. It has not been validated against real flood data.

## Built with

- Next.js and Tailwind CSS
- Supabase (Postgres, Storage, Row Level Security)
- Google Gemini API for photo analysis
- Open-Meteo for the rain forecast
- Leaflet and OpenStreetMap (maps), Nominatim (area names)
- Vercel (hosting)

## Security

- Row Level Security: visitors can read and add reports, but cannot edit or delete them
- Secret keys are used only on the server
- Uploads are limited to JPG, PNG and WEBP up to 5 MB

## Run it locally

    npm install
    npm run dev

Create `.env.local` with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY` and `ADMIN_CODE`. The database also needs the `reports` table, the `report-photos` storage bucket and their access policies.

## Challenges

- Getting the server API keys right: invalid keys stopped scoring until we traced each error in the terminal.
- The AI model was sometimes busy, so the app now falls back to other Gemini models.

## Limitations

- No user accounts or spam protection yet
- The location comes from the reporter's device and can be inaccurate
- AI results can be wrong and should be checked by a person

## Future plans

- Pick the location with a map pin
- Accounts for city teams
- Combine duplicate reports of the same drain
- More languages

## AI disclosure

Google Gemini analyses the photos inside the app. An AI assistant (Claude, by Anthropic) helped with planning, code and documentation.