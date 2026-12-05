# Weighbridge tracker

A small Next.js app for daily weighbridge entries: dispatch by party, size and vehicle, plus stock and mines boulder transfers to the hopper. Entries are kept in a Postgres database so everyone sees the same log on any phone or laptop. A shared password protects the whole site.

## Deploy on Vercel

1. In Vercel, choose **Add New → Project** and import this GitHub repository. Keep the default settings.
2. Open the project's **Storage** tab, add a **Neon (Postgres)** database and connect it to the project. This sets `DATABASE_URL` for you.
3. Under **Settings → Environment Variables**, add `APP_PASSWORD` with the password people will type to get in.
4. Redeploy from the **Deployments** tab so both variables take effect.

On first load the app creates its table and loads the 104 rows transcribed from the register photos for 1 to 4 Dec 2026 (`data/seed.json`). After that the database is the only source, and the seed file is never loaded again.

Changing `APP_PASSWORD` signs everyone out.

## Run locally

```
npm install
DATABASE_URL=postgres://... APP_PASSWORD=secret npm run dev
```

## Data

The `entries` table stores one row per weighing: date, movement (Dispatch, Stock boulder to hopper, Mines boulder to hopper), RST, vehicle, party, size, and tare, gross and net in tonnes, with net as written on the slip. The page works out gross minus tare and flags rows where the written net doesn't match.

## Reading register photos

The "Add entries from a register photo" section sends a photo of one register page to Claude (model `claude-opus-5-5`) and shows the rows it reads in an editable table. Rows whose net doesn't equal gross minus tare are red, hard-to-read ones amber, and RSTs already in the log are unticked. Nothing is saved until you tap Save.

This needs an Anthropic API key in Vercel: add `ANTHROPIC_API_KEY` under Settings → Environment Variables (Secret, Production), then redeploy. Each page costs roughly 5 to 20 US cents to read, depending on how many rows it has (an estimate, not measured).

The register rows for 4 Dec 2026 are in `data/seed-2026-12-04.json` and load once, like the earlier days.

## Importing rows (for rows transcribed outside the app)

`POST /api/import` with header `Authorization: Bearer <IMPORT_TOKEN>` and a JSON body `{"source": "Register photo 5 Dec", "rows": [...]}`. Each row: `date` (YYYY-MM-DD), `flow` (Dispatch | Stock boulder to hopper | Mines boulder to hopper | Mines boulder to plant stock), `rst`, `vehicle`, `party`, `material` (Dust | 10mm | 20mm | Boulder | Other), `tare`, `gross`, `net` (tonnes, net as written, null if missing), optional `unclear` and `note`. Up to 200 rows per call. The reply lists RSTs `inserted`, `completed` (a pending row got its gross) and `duplicate` (skipped). Set `IMPORT_TOKEN` (16+ characters) in Vercel to turn it on.

The photo upload section only shows when `ANTHROPIC_API_KEY` is set.
