import os
import tempfile
from fastapi import FastAPI, File, UploadFile, HTTPException
from faster_whisper import WhisperModel

app = FastAPI(title="RepFlow Local STT")

MODEL_SIZE = os.getenv("WHISPER_MODEL", "small")
INITIAL_PROMPT = (
    "Indian medical representative speaking English and Hinglish about doctor visit, chemist shop, "
    "Dr. Sharma, Dr. Kulkarni, Baner, Kothrud, Deccan, Civil Lines, "
    "Pan-40, Azithral 500, Dolo 650, Telma 40, Augmentin 625, Montair LC, Shelcal 500, Razo-D, "
    "samples, strips, tablets, boxes, POB order, dizziness, nausea, rash, mild acidity, next Tuesday, Monday, kal."
)

# Load once at container startup (pre-baked in Dockerfile so zero runtime download wait)
model = WhisperModel(MODEL_SIZE, device="cpu", compute_type="int8")


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL_SIZE, "compute": "cpu-int8"}


@app.post("/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    content = await audio.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty audio payload")
    if len(content) > 4 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Audio exceeds 4MB limit")

    suffix = ".webm" if "webm" in (audio.content_type or "") else ".wav"
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(content)
            tmp_path = tmp.name

        segments, info = model.transcribe(
            tmp_path,
            language="en",
            task="transcribe",
            initial_prompt=INITIAL_PROMPT,
            temperature=0.0,
            vad_filter=True,
        )
        text = " ".join(seg.text.strip() for seg in segments).strip()
        return {
            "ok": True,
            "transcript": text,
            "durationSec": round(getattr(info, "duration", 0.0), 2),
        }
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
