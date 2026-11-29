import { useEffect, useRef, useState } from 'react';
import { MicIcon, StopIcon, VolumeIcon } from './Icons.jsx';

const SAMPLES = [
  {
    id: 'doctor-alert',
    title: 'Sample 1: Dr. Kulkarni + Side Effect',
    subtitle: 'Pan-40 (6 samples), dizziness flag, Tuesday',
    file: '/samples/sample-doctor-alert.wav',
    caption: 'Dr. Kulkarni Civil Lines, Pan-40 6 samples diye, patient reported dizziness, follow up next Tuesday',
  },
  {
    id: 'chemist-order',
    title: 'Sample 2: Shree Ganesh Medical POB',
    subtitle: 'Azithral 500 (20 boxes), Dolo-650 (3 samples)',
    file: '/samples/sample-chemist-order.wav',
    caption: 'Shree Ganesh Medical Kothrud, Azithral 500 20 boxes order, Dolo-650 3 samples, call tomorrow morning',
  },
  {
    id: 'clinic-routine',
    title: 'Sample 3: Dr. Deshmukh Multi-Drug',
    subtitle: 'Telma 40 (4), Montair LC (5), mild acidity',
    file: '/samples/sample-clinic-routine.wav',
    caption: 'Dr. Deshmukh Deccan, Telma 40 4 samples, Montair LC 5 samples, mild acidity noted, follow up Friday',
  },
];

export function VoiceCapture({ busy, onSubmitAudio, onSubmitText }) {
  const [recording, setRecording] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(18);
  const [liveCaption, setLiveCaption] = useState('');
  const [micError, setMicError] = useState('');
  const [manualText, setManualText] = useState('');
  const [activeSample, setActiveSample] = useState('');

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const recognitionRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const captionRef = useRef('');

  function cleanupStream() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }

  useEffect(() => () => cleanupStream(), []);

  async function startRecording() {
    setMicError('');
    setLiveCaption('');
    captionRef.current = '';
    chunksRef.current = [];

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone API unavailable here. Use the Sample Audio buttons or type below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';

      const recorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 16000,
      });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        cleanupStream();
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: mimeType.split(';')[0] });
        if (blob.size > 0) {
          await onSubmitAudio(blob, captionRef.current, true);
        }
      };

      // Parallel browser captions when supported (Chrome/Edge)
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = 'en-IN';
          rec.interimResults = true;
          rec.continuous = false;
          rec.onresult = (event) => {
            const text = Array.from(event.results)
              .map((r) => r[0].transcript)
              .join(' ');
            captionRef.current = text;
            setLiveCaption(text);
          };
          rec.onerror = () => {};
          rec.start();
          recognitionRef.current = rec;
        } catch {}
      }

      recorder.start();
      setRecording(true);
      setSecondsLeft(18);
      timerRef.current = setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            stopRecording();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      cleanupStream();
      setRecording(false);
      if (err?.name === 'NotAllowedError') {
        setMicError('Microphone permission denied. Allow mic in browser settings, or click any Sample Audio below.');
      } else {
        setMicError('Could not access microphone. Use any Sample Audio clip or text box below.');
      }
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupStream();
      setRecording(false);
    }
  }

  async function runSampleAudio(sample) {
    setMicError('');
    setActiveSample(sample.id);
    setLiveCaption(sample.caption);
    try {
      const audioPlayer = new Audio(sample.file);
      audioPlayer.play().catch(() => {});
      const res = await fetch(sample.file);
      const blob = await res.blob();
      await onSubmitAudio(blob, sample.caption, false);
    } finally {
      setActiveSample('');
    }
  }

  async function handleTextSubmit(e) {
    e.preventDefault();
    if (!manualText.trim() || busy) return;
    const text = manualText.trim();
    setManualText('');
    await onSubmitText(text);
  }

  return (
    <section className="card mic-zone" aria-label="Voice visit capture">
      <div>
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>
          1. Tap &amp; Speak After Clinic / Chemist Visit (15s)
        </h2>
        <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
          Speak Hinglish naturally: Doctor/Chemist name, medicine samples/orders, feedback &amp; next visit.
        </p>
      </div>

      <button
        type="button"
        className={`mic-btn ${recording ? 'recording' : ''}`}
        disabled={busy}
        onClick={recording ? stopRecording : startRecording}
        aria-pressed={recording}
        aria-label={recording ? 'Stop voice recording' : 'Start voice recording'}
      >
        {recording ? <StopIcon /> : <MicIcon />}
        <span>{busy ? 'Working...' : recording ? `Stop (${secondsLeft}s)` : 'Speak Visit'}</span>
      </button>

      {liveCaption && (
        <div
          style={{
            width: '100%',
            textAlign: 'left',
            padding: '8px 12px',
            background: 'var(--surface-muted)',
            borderRadius: 8,
            fontSize: '0.84rem',
          }}
        >
          <strong>Live Caption:</strong> {liveCaption}
        </div>
      )}

      {micError && (
        <div className="warn-box" style={{ width: '100%', textAlign: 'left' }} role="alert">
          {micError}
        </div>
      )}

      <div style={{ width: '100%', textAlign: 'left', marginTop: 4 }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
          No microphone? Click a real voice clip to play &amp; test the full audio pipeline:
        </div>
        <div className="sample-grid">
          {SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              className="sample-btn"
              disabled={busy}
              onClick={() => runSampleAudio(sample)}
            >
              <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                <VolumeIcon size={14} />
                {activeSample === sample.id ? 'Running...' : sample.title}
              </div>
              <div style={{ color: 'var(--ink-muted)', marginTop: 3 }}>{sample.subtitle}</div>
            </button>
          ))}
        </div>
      </div>

      <form className="text-fallback" onSubmit={handleTextSubmit}>
        <input
          type="text"
          className="input-field"
          value={manualText}
          onChange={(e) => setManualText(e.target.value)}
          placeholder="Or type/paste visit note (e.g. Dr. Rao MG Road, Telma 40 5 samples, Friday)"
          aria-label="Type or paste visit note fallback"
        />
        <button type="submit" className="btn-primary" disabled={busy || !manualText.trim()}>
          Log
        </button>
      </form>
    </section>
  );
}
