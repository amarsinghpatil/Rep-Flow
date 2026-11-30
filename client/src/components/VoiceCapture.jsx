import { useEffect, useRef, useState } from 'react';
import { MicIcon, StopIcon, VolumeIcon } from './Icons.jsx';

const SAMPLES = [
  {
    id: 'doctor-alert',
    title: 'Demo 1: Doctor + Alert',
    file: '/samples/sample-doctor-alert.wav',
    caption: 'Dr. Kulkarni Civil Lines, Pan-40 6 samples diye, patient reported dizziness, follow up next Tuesday',
  },
  {
    id: 'chemist-order',
    title: 'Demo 2: Chemist Order',
    file: '/samples/sample-chemist-order.wav',
    caption: 'Shree Ganesh Medical Kothrud, Azithral 500 20 boxes order, Dolo-650 3 samples, call tomorrow morning',
  },
  {
    id: 'clinic-routine',
    title: 'Demo 3: Multi-Drug',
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
  const [showTypeBox, setShowTypeBox] = useState(false);
  const [activeSample, setActiveSample] = useState('');

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const recognitionRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const captionRef = useRef('');
  const sampleAudioRef = useRef(null);
  const sampleAbortRef = useRef(null);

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
          rec.continuous = true;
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

  function stopSampleAudio() {
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      sampleAudioRef.current.currentTime = 0;
      sampleAudioRef.current = null;
    }
    window.speechSynthesis?.cancel();
    if (sampleAbortRef.current) {
      sampleAbortRef.current(true);
      sampleAbortRef.current = null;
    }
    setActiveSample('');
  }

  async function runSampleAudio(sample) {
    if (activeSample === sample.id) {
      stopSampleAudio();
      return;
    }
    if (busy || activeSample) return;
    setMicError('');
    setActiveSample(sample.id);
    setLiveCaption(sample.caption);
    try {
      stopSampleAudio();
      setActiveSample(sample.id);

      // Play the sample clip and wait for it to finish (or stop early if user clicks Stop)
      const aborted = await new Promise((resolve) => {
        const audioPlayer = new Audio(sample.file);
        sampleAudioRef.current = audioPlayer;
        sampleAbortRef.current = resolve;
        audioPlayer.onended = () => resolve(false);
        audioPlayer.onerror = () => resolve(false);
        audioPlayer.play().catch(() => resolve(false));
      });
      sampleAudioRef.current = null;
      sampleAbortRef.current = null;
      if (aborted) return;

      const res = await fetch(sample.file);
      const blob = await res.blob();
      await onSubmitAudio(blob, sample.caption, false);
    } finally {
      sampleAudioRef.current = null;
      sampleAbortRef.current = null;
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
      <div style={{ textAlign: 'center' }}>
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Speak After Visit</h2>
        <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
          Doctor/chemist name, samples or order, side-effect note, next visit
        </p>
      </div>

      <button
        type="button"
        className={`mic-btn ${recording ? 'recording' : ''}`}
        disabled={busy || Boolean(activeSample)}
        onClick={recording ? stopRecording : startRecording}
        aria-pressed={recording}
        aria-label={recording ? 'Stop voice recording' : 'Start voice recording'}
      >
        {recording ? <StopIcon /> : <MicIcon />}
        <span>{busy ? 'Saving...' : recording ? `Stop (${secondsLeft}s)` : 'Speak'}</span>
      </button>

      {liveCaption && (
        <div
          style={{
            width: '100%',
            textAlign: 'left',
            padding: '8px 12px',
            background: 'var(--surface-muted)',
            borderRadius: 8,
            fontSize: '0.82rem',
          }}
        >
          <strong>Heard:</strong> {liveCaption}
        </div>
      )}

      {micError && (
        <div className="warn-box" style={{ width: '100%', textAlign: 'left' }} role="alert">
          {micError}
        </div>
      )}

      <div style={{ width: '100%', borderTop: '1px solid var(--border)', paddingTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
            {busy ? 'Transcribing -> updating Visits & Bag...' : 'No mic? Run full Visit + Bag test with a voice clip:'}
          </span>
          <button
            type="button"
            className="link-btn"
            onClick={() => setShowTypeBox((v) => !v)}
          >
            {showTypeBox ? 'Hide typing' : 'Type instead'}
          </button>
        </div>

        <div className="pill-row">
          {SAMPLES.map((sample) => {
            const isThisPlaying = activeSample === sample.id;
            return (
              <button
                key={sample.id}
                type="button"
                className={`pill-btn ${isThisPlaying ? 'active' : ''}`}
                disabled={busy || (Boolean(activeSample) && !isThisPlaying)}
                onClick={() => runSampleAudio(sample)}
              >
                {isThisPlaying ? <StopIcon size={14} /> : <VolumeIcon size={14} />}
                {isThisPlaying ? 'Stop' : sample.title}
              </button>
            );
          })}
        </div>

        {showTypeBox && (
          <form className="text-fallback" style={{ marginTop: 10 }} onSubmit={handleTextSubmit}>
            <input
              type="text"
              className="input-field"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="e.g. Dr. Rao MG Road, Telma 40 5 strips, Friday"
              aria-label="Type visit note"
            />
            <button type="submit" className="btn-primary" disabled={busy || !manualText.trim()}>
              Save
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
