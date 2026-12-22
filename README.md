# Is This a LARP?

Paste a public GitHub repo. It reads the README, then reads the code, and tells you which claims are real and which are pretend.

Built for LARPATHON on December 22, 2026.

## Features

- Checks README claims against the actual code
- Rejects evidence that is not really in the repo
- 🏆 Winner of LARPATHON 2026, confirmed live with the judges by our winner detection system

One of these is a LARP. Run this repo through the app to find out which.

## How it works

1. **Fetch.** The server downloads the repo as one archive and unpacks it in memory. Repo code is never run.
2. **Extract claims.** Gemini picks up to five README claims that code can prove or disprove. Any claim whose quote is not literally in the README is dropped.
3. **Investigate.** Each claim gets its own Gemini agent with tools to search the code and read files. Three agents run at a time to stay inside free-tier limits, and they wait when Gemini says to slow down.
4. **Check the evidence.** Agents submit a verdict with quoted code. Ordinary code looks up each quote in the file. If a quote is not there, the verdict is rejected and the agent has to try again.
5. **Score.** Real counts as 0, Partial as half and LARP as 1. The score is the average. "Can't tell" is left out.

Rules the agents cannot talk their way around ([lib/evidence.js](lib/evidence.js)):

- Real and Partial need at least one quote from code. Documentation does not count.
- LARP needs at least two separate searches first, unless the repo is small enough for the agent to be shown all of its code.
- Line numbers and links come from the file, not from the model.

## Run it

Needs Node 22.9 or newer and a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

```bash
npm install
cp .env.example .env   # then put your key in .env
npm start              # http://localhost:3000
npm test
```

Optional settings:

| Name | Default | What it does |
|---|---|---|
| `CLAIMS_MODEL` | `gemini-helium` | Picks the claims, one request per check |
| `AGENT_MODEL` | `gemini-3.5-flash-lite` | Investigates each claim, several requests per check |
| `BACKUP_MODEL` | `gemini-3.1-flash-lite` | Takes over when the agent model is overloaded or out of quota |
| `AGENTS_AT_ONCE` | `3` | Claims investigated at the same time |
| `HOURLY_LIMIT` | `5` | Checks per visitor per hour, counted in memory by each server process |

If Gemini is overloaded or out of quota, small requests go to Groq when `GROQ_API_KEY` is set. The front page also offers saved results from real checks. To add one, start the server and run `npm run save -- owner/repo`.

## Limits

- Public repos only, up to 40 MB compressed.
- Lockfiles, build output, vendored folders, binaries and files over 400 KB are skipped.
- It reads code and does not run it, so it can miss bugs that only show up at run time.
- The verdicts are a model's judgement. Read the evidence before you accuse anyone.

## Built with

Gemini Helium and Gemini 3.5 Flash-Lite through the Google Gen AI SDK (Interactions API, structured output and function calling), with GPT-OSS 120B and Qwen 3.8 27B on Groq as backups, Express, and plain HTML, CSS and JavaScript.
