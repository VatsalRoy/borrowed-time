# Borrowed Time · frontend

The web app for [Borrowed Time](../README.md): React 19, TypeScript, Vite and Tailwind CSS,
with backgrounds and text effects from [React Bits](https://reactbits.dev).

| Screen | For | What it does |
|---|---|---|
| Home | everyone | the story, one engine you can age, results |
| Control room | planners | simulated fleet, or the live NASA fleet from the API |
| Savings | plant managers, finance | business case; re-run on the API with your costs |
| Learn | first-time visitors | the project in 10 chapters |
| Proof | engineers, hiring managers | claims with evidence, a drift test, architecture, the builder |

```bash
npm install
cp .env.example .env.local   # VITE_API_URL + the READ key; leave empty to use built-in demo data
npm run dev                  # http://localhost:5173
npm run build                # type-check and build into dist/
```

Routing uses the address hash (`#/control`), so `dist/` works on any static host.
Without the API settings every screen runs on built-in demo data, and the nav badge says so.