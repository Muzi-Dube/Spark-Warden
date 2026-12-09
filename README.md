# SparkCheck

**A pre-work safety check for electricians and HVAC technicians.** Describe a job (or upload a nameplate photo) and get a clear Safe / Warning / Danger result with a checklist, before the power goes on.

Built for the PromptWars x In AI era hackathon, challenge *From Chaos to Action: The Gemini Life Bridge*.

Live demo: `<your Cloud Run URL>`

## The problem
Electrical mistakes (wrong breaker for the wire, skipped lockout/tagout, undischarged capacitors) injure people and destroy equipment. Job details are usually messy notes, not clean forms.

## How it works
```
messy text / photo  ->  Gemini extracts facts (JSON)  ->  rules verify  ->  flags + checklist
```
1. **Input:** free text and an optional photo.
2. **Gemini** extracts voltage, phase, breaker, wire gauge, and which safety steps were mentioned. It gives no safety advice.
3. **Verification:** plain code rules decide Safe / Warning / Danger. The AI cannot override them, even if the input says "ignore safety rules".
4. **Output:** findings with a one-line fix each, plus a pre-work checklist.

## Challenge requirements
| Requirement | How SparkCheck meets it |
|---|---|
| Messy input | Free text and photos |
| Gemini to structured output | JSON extraction, then a checklist and alerts |
| Verify before suggesting action | Deterministic rules in `rules.js` |
| Easy, accessible, secure | Labelled form, keyboard use, contrast, status shown by text and icon; API key only on the server |
| Deployed on Cloud Run | See below |

## Rules checked
Voltage mismatch, phase mismatch, breaker too large for wire, load vs breaker (125%), missing lockout/tagout, missing test-for-dead, missing capacitor discharge, high voltage (over 600V), low AI confidence.

## Tech
React (JSX) + Vite frontend, Node + Express backend, Gemini API, Docker, Google Cloud Run.

## Run locally
```bash
npm install
export GEMINI_API_KEY=your_key
cd client && npm install && npm run build && cd ..
npm start        # http://localhost:8080
```

## Deploy
```bash
gcloud run deploy sparkcheck --source . --region asia-south1 \
  --allow-unauthenticated --max-instances 1 \
  --set-env-vars GEMINI_API_KEY=your_key
```

## Limits
Advisory only. Ampacity values are a simplified copper table. Always follow local code, the equipment manual and a qualified supervisor. Contact details on the Contact page are fictional.
