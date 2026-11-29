# RepFlow — Hinglish Voice Visit Co-Pilot for Indian Field & Medical Reps

Built for the **Scaler × Wispr Flow "India Runs on Voice" Hackathon (Round 2: Nov 27–30, 2026)**.

RepFlow eliminates the **10 PM "memory dump"** for India's **6–6.5 lakh Medical Representatives (MRs)** and field sales reps. One **15-second Hinglish voice note** right outside a doctor's clinic or chemist shop automatically triggers **4 real outputs**:

1. **Structured Visit Log (DCR)** — Doctor/Chemist name, area, medicines detailed, order intent.
2. **Live Sample Bag Math** — Automatically subtracts distributed sample strips and flags low stock.
3. **Safety / Side-Effect Red-Flag Alert** — Automatically flags adverse-event reports (*dizziness, rash, nausea, acidity*) for compliance follow-up.
4. **Follow-Up Schedule + 1-Tap WhatsApp Stockist/Manager Card** — Extracts next visit day/date and formats an editable message.

---

## Quick Start (One Command via Docker — Zero API Keys Needed)

```bash
docker compose up --build
```

Then open **`http://localhost:5173`** in Chrome/Edge.

- **Works with NO API keys:** No `.env` file or paid LLM key is required. Audio transcription runs locally inside the `stt` container (`faster-whisper`) and field extraction + bag math + safety rules run deterministically in `server`.
- **No microphone on your test machine?** Click **`Demo 1: Doctor + Alert`**, **`Demo 2: Chemist Order`**, or **`Demo 3: Multi-Drug`** on the **Speak** tab to run real spoken audio through the full pipeline.
- **Doctor Memory, Bag Stock & Reporting:**
  - **Visits** tab: Search any doctor/store before walking in to see past samples, orders & safety flags, plus **Share Summary** (WhatsApp) and **CSV Report**.
  - **Bag** tab: Track **Samples Left in Bag**, add/edit custom medicines via **`+ Add / Set Stock`**, or click **Refill Bag**.

---

## Environment Variables (Optional)

All environment variables are optional and documented in [`.env.example`](./.env.example):

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3001` | Backend Express API port |
| `ALLOWED_ORIGIN` | `http://localhost:5173` | Allowed CORS origin for the frontend |
| `STT_SERVICE_URL` | `http://stt:8000` | Internal Docker URL for local `faster-whisper` STT |
| `GEMINI_API_KEY` | *(unset)* | Optional (can also be pasted in `⚙ Settings` in the browser). When unset, runs 100% locally via `faster-whisper` + rule parser. |
| `GEMINI_MODEL` | `gemini-flash-lite-latest` | Gemini model used when `GEMINI_API_KEY` is configured |

---

## Running Tests

```bash
cd server
npm install
npm test
```
