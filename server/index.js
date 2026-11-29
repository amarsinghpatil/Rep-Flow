import dotenv from 'dotenv';
dotenv.config({ override: true });
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 3001);
const { app } = createApp();

app.listen(PORT, () => {
  const hasKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  console.log(`RepFlow API listening on http://localhost:${PORT}`);
  console.log(
    hasKey
      ? 'Mode: Gemini API + Local Rule Engine'
      : 'Mode: Local Zero-Key Engine (GEMINI_API_KEY not set)'
  );
});
