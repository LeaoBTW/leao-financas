# Leão Finanças

Personal finance app for Android that pulls bank accounts, credit cards, transactions and investments from **Brazil's Open Finance** through [Pluggy](https://pluggy.ai/) and turns them into a monthly overview: what came in, what went out, card bills, budgets and goals.

It is in daily use by three people. Each person runs their own Supabase project, and the same APK works for everyone: on first launch the app asks for the project URL and key.

> The UI, code identifiers and docs are in Portuguese, since the users are Brazilian.

## Highlights

- **Open Finance sync**: a Supabase Edge Function (Deno) pulls accounts, transactions, card bills and investments from Pluggy on a daily `pg_cron` schedule, plus on demand from the app.
- **Security first**: the Pluggy client secret lives only in **Supabase Vault** (the app sends it once and discards it). Every table has row-level security, `security definer` functions pin `search_path`, and the on-device query cache is **encrypted**. Optional biometric lock.
- **Smart classification**: detects internal transfers (same-person Pix, card bill payments, matching in/out pairs), user rules by description or by the counterparty's CPF/CNPJ, Pluggy categories with user overrides, tags and notes.
- **Credit cards done right**: open and closed bills, installments shown once per purchase, future installments the bank already reported, manual cards with closing and due dates.
- **Planning**: budgets, savings goals, fixed expenses detected from history, recurring items, "how much can I still spend this month", receivables and payables with partial payments.
- **Receipts**: attach photos (compressed to WebP on device) or PDFs to any transaction, stored in a private Storage bucket.
- **Shipping**: APK builds with EAS and over-the-air updates with `expo-updates` (fingerprint runtime versions), with in-app release notes.

## Stack

| Layer | Tech |
|---|---|
| App | React Native 0.86, Expo SDK 57, Expo Router, TypeScript, TanStack Query (persisted, encrypted cache), react-native-svg charts |
| Backend | Supabase: PostgreSQL (RLS, views, `pg_cron`, Vault), Edge Functions in Deno, Storage |
| Integrations | Pluggy API (Open Finance aggregation) |
| Tooling | EAS Build and EAS Update, PowerShell scripts to install and update every user's backend |

## Structure

```
mobile/            Expo / React Native app (screens in app/, data, context, components in src/)
supabase/
  migrations/      schema, RLS, Vault, functions and schedules, in date order
  functions/       salvar-credenciais, validar-conexao, sync and _shared (Pluggy and Supabase clients)
scripts/           install/update the backend for each user, publish OTA updates, end-to-end backend test
atalhos/           double-click .bat shortcuts for the scripts (Windows)
docs/              setup guide and user guide (Portuguese)
```

## Docs (Portuguese)

- [GUIA-COMPLETO.md](docs/GUIA-COMPLETO.md): from zero to APK (accounts, backend, app, updates, technical reference, troubleshooting).
- [GUIA-USUARIO.md](docs/GUIA-USUARIO.md): setting up the app on a new phone.

## How it was built

Designed and maintained by me, [Gabriel Leão](https://github.com/LeaoBTW), with AI pair programming (Claude). My part: the product and every feature decision, the data model and security rules, testing against real bank data from three users, and running the builds and releases.
