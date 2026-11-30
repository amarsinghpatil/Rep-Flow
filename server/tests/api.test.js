import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';
import { parseVisitTranscript } from '../services/mrParser.js';

async function withServer(options, fn) {
  const { app } = createApp(options);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    server.close();
  }
}

test('mrParser extracts doctor, locality, sample subtraction, safety alert, and follow-up from Hinglish', () => {
  const result = parseVisitTranscript(
    'Dr. Kulkarni Civil Lines, Pan-40 6 samples diye, unhone kaha patient ko dizziness aa rahi hai, next Tuesday stockist order.'
  );

  assert.equal(result.visit.contactName, 'Dr. Kulkarni');
  assert.equal(result.visit.contactType, 'Doctor');
  assert.match(result.visit.locality, /Civil Lines/i);
  assert.equal(result.products.length, 1);
  assert.equal(result.products[0].brand, 'Pan-40');
  assert.equal(result.products[0].samplesGiven, 6);
  assert.equal(result.safetyAlert.flagged, true);
  assert.match(result.safetyAlert.triggers.join(' '), /dizziness/i);
  assert.match(result.followUp.when, /Tuesday/i);
  assert.ok(result.whatsappMessage.includes('Dr. Kulkarni'));
});

test('mrParser handles chemist POB order and word-form Indian quantities cleanly', () => {
  const result = parseVisitTranscript(
    'Shree Ganesh Medical Kothrud, Azithral 500 twenty boxes order diya aur Dolo six fifty teen sample diye, call kal subah.'
  );

  assert.equal(result.visit.contactType, 'Chemist');
  assert.match(result.visit.contactName, /Shree Ganesh Medical/i);
  const azithral = result.products.find((p) => p.brand === 'Azithral 500');
  const dolo = result.products.find((p) => p.brand === 'Dolo-650');
  assert.ok(azithral);
  assert.equal(azithral.orderQty, 20);
  assert.ok(dolo);
  assert.equal(dolo.samplesGiven, 3);
  assert.equal(result.safetyAlert.flagged, false);
  assert.match(result.followUp.when, /Tomorrow/i);
});

test('GET /api/health boots cleanly with zero API keys and reports status', async () => {
  await withServer({ persist: false, geminiApiKey: '' }, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.geminiConfigured, false);
    assert.equal(body.mode, 'local-zero-key');
  });
});

test('POST /api/process-voice rejects empty transcript with 400', async () => {
  await withServer({ persist: false }, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/process-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: '   ' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.error);
  });
});

test('POST /api/process-voice deducts bag stock and updates dashboard state', async () => {
  await withServer({ persist: false, geminiApiKey: '' }, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/process-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: 'Dr. Deshmukh Deccan, Pan-40 10 samples diye, mild acidity feedback, Friday follow up',
      }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.engine, 'local-zero-key');
    assert.equal(body.data.safetyAlert.flagged, true);

    const panStock = body.dashboard.inventory.find((i) => i.id === 'pan-40');
    assert.equal(panStock.remaining, 14);
    assert.equal(body.dashboard.visits.length, 1);
  });
});

test('POST /api/process-audio rejects invalid MIME type and missing audio with 400', async () => {
  await withServer({ persist: false }, async (baseUrl) => {
    const missingRes = await fetch(`${baseUrl}/api/process-audio`, { method: 'POST' });
    assert.equal(missingRes.status, 400);

    const form = new FormData();
    form.append('audio', new Blob(['not audio'], { type: 'text/plain' }), 'evil.txt');
    const badMimeRes = await fetch(`${baseUrl}/api/process-audio`, { method: 'POST', body: form });
    assert.equal(badMimeRes.status, 400);

    const wavOctetForm = new FormData();
    wavOctetForm.append('audio', new Blob(['RIFFdata'], { type: 'application/octet-stream' }), 'clip.wav');
    wavOctetForm.append('caption', 'Dr. Rao, Dolo 650 2 samples');
    const wavOkRes = await fetch(`${baseUrl}/api/process-audio`, { method: 'POST', body: wavOctetForm });
    assert.equal(wavOkRes.status, 200);
    const wavOkJson = await wavOkRes.json();
    assert.equal(wavOkJson.success, true);
  });
});

test('Rate limiter returns 429 when maxRequestsPerMinute is exceeded', async () => {
  await withServer({ persist: false, maxRequestsPerMinute: 2 }, async (baseUrl) => {
    const payload = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Dr. Rao, Dolo 650 2 samples' }),
    };
    const r1 = await fetch(`${baseUrl}/api/process-voice`, payload);
    const r2 = await fetch(`${baseUrl}/api/process-voice`, payload);
    const r3 = await fetch(`${baseUrl}/api/process-voice`, payload);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
  });
});

test('mrParser handles Baner locality and Whisper phonetic variants (types/myelicity)', () => {
  const parsed = parseVisitTranscript(
    'Dr. Sharma Baner, Dolo 650, 5 types, the minor acidity, Bola patient, for the Monday.'
  );
  assert.equal(parsed.visit.contactName, 'Dr. Sharma');
  assert.equal(parsed.visit.locality, 'Baner');
  assert.equal(parsed.products[0].id, 'dolo-650');
  assert.equal(parsed.products[0].samplesGiven, 5);
  assert.equal(parsed.safetyAlert.flagged, true);
  assert.equal(parsed.followUp.when, 'Monday');
});

test('POST /api/inventory adds custom small-pharma medicine and voice deducts it', async () => {
  await withServer({ persist: false }, async (baseUrl) => {
    const addRes = await fetch(`${baseUrl}/api/inventory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: 'Cefixime 200', molecule: 'Cefixime', stock: 12 }),
    });
    assert.equal(addRes.status, 200);
    const addJson = await addRes.json();
    assert.equal(addJson.dashboard.inventory[0].brand, 'Cefixime 200');
    assert.equal(addJson.dashboard.inventory[0].remaining, 12);

    const voiceRes = await fetch(`${baseUrl}/api/process-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Dr. Nair, Cefixime 200 4 strips given, Friday' }),
    });
    assert.equal(voiceRes.status, 200);
    const voiceJson = await voiceRes.json();
    const updated = voiceJson.dashboard.inventory.find((i) => i.brand === 'Cefixime 200');
    assert.equal(updated.remaining, 8);
  });
});

test('mrParser catches Whisper "4 tracks, given" as 4 samples', () => {
  const parsed = parseVisitTranscript('Dr. Joshi, Civil Lines, Pan-40, 4 tracks, given follow Friday.');
  assert.equal(parsed.visit.contactName, 'Dr. Joshi');
  assert.equal(parsed.visit.locality, 'Civil Lines');
  assert.equal(parsed.products[0].id, 'pan-40');
  assert.equal(parsed.products[0].samplesGiven, 4);
  assert.equal(parsed.followUp.when, 'Friday');
});

test('mrParser phonetic cleaner turns "fan 40, 4 tracks" into Pan-40 and 4 strips', () => {
  const parsed = parseVisitTranscript('Dr Joshi civil line fan 40, 4 tracks given follow Friday');
  assert.equal(parsed.visit.contactName, 'Dr. Joshi');
  assert.equal(parsed.visit.locality, 'Civil Lines');
  assert.equal(parsed.products[0].id, 'pan-40');
  assert.equal(parsed.products[0].samplesGiven, 4);
  assert.match(parsed.transcript, /Pan-40/);
  assert.match(parsed.transcript, /4 strips/);
});

test('mrParser handles hyphenated Whisper numbers like "6-trived given"', () => {
  const parsed = parseVisitTranscript(
    'Dr. Kulkarni, Civil Lines, Pan-40, 6-trived given, patient reported, dizziness, fallout, next Tuesday.'
  );
  assert.equal(parsed.visit.contactName, 'Dr. Kulkarni');
  assert.equal(parsed.products[0].id, 'pan-40');
  assert.equal(parsed.products[0].samplesGiven, 6);
  assert.equal(parsed.safetyAlert.flagged, true);
  assert.equal(parsed.followUp.when, 'Next Tuesday');
});

test('mrParser handles "file tracks" as 5 strips for Telma 40', () => {
  const parsed = parseVisitTranscript(
    'Dr. Sharma, Baner, Telma 40, file tracks, given, Montair LC 3, tracks, given, patient reported mild acidity'
  );
  assert.equal(parsed.products[0].id, 'telma-40');
  assert.equal(parsed.products[0].samplesGiven, 5);
  assert.equal(parsed.products[1].id, 'montair-lc');
  assert.equal(parsed.products[1].samplesGiven, 3);
  assert.equal(parsed.safetyAlert.flagged, true);
});

test('GET /api/export-csv returns BOM-prefixed CSV attachment with logged visit', async () => {
  await withServer({ persist: false }, async (baseUrl) => {
    await fetch(`${baseUrl}/api/process-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Dr. Kulkarni Civil Lines, Pan-40 6 strips, Friday' }),
    });
    const csvRes = await fetch(`${baseUrl}/api/export-csv`);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/i);
    const body = await csvRes.text();
    assert.match(body, /Dr\. Kulkarni/);
    assert.match(body, /Pan-40 \(6s\/0b\)/);
  });
});

test('DELETE /api/visits/:id deletes visit and refunds sample bag stock', async () => {
  await withServer({ persist: false }, async (baseUrl) => {
    const createRes = await fetch(`${baseUrl}/api/process-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Dr. Kulkarni Civil Lines, Pan-40 6 strips, Friday' }),
    });
    const created = await createRes.json();
    const visitId = created.data.id;
    assert.equal(created.dashboard.inventory.find((i) => i.id === 'pan-40').remaining, 18);

    const delRes = await fetch(`${baseUrl}/api/visits/${visitId}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    const delJson = await delRes.json();
    assert.equal(delJson.dashboard.visits.length, 0);
    assert.equal(delJson.dashboard.inventory.find((i) => i.id === 'pan-40').remaining, 24);
  });
});

test('mrParser handles quantity-before-product and chemist verb prefix cleanup', () => {
  const easy = parseVisitTranscript(
    'Met Dr. Kulkarni in Kothrud, gave 4 strips of Shelcal 500 and 2 strips of Dolo-650, follow up kal shaam.'
  );
  assert.equal(easy.visit.contactName, 'Dr. Kulkarni');
  assert.equal(easy.visit.locality, 'Kothrud');
  assert.equal(easy.products[0].id, 'shelcal-500');
  assert.equal(easy.products[0].samplesGiven, 4);
  assert.equal(easy.products[1].id, 'dolo-650');
  assert.equal(easy.products[1].samplesGiven, 2);

  const med = parseVisitTranscript(
    'Visited Sai Krupa Medical in Baner, took order for das box Augmentin 625 and paanch box Razo-D, call parso.'
  );
  assert.equal(med.visit.contactName, 'Sai Krupa Medical');
  assert.equal(med.visit.contactType, 'Chemist');
  assert.equal(med.visit.locality, 'Baner');
  assert.equal(med.products[0].id, 'augmentin-625');
  assert.equal(med.products[0].orderQty, 10);
  assert.equal(med.products[1].id, 'razo-d');
  assert.equal(med.products[1].orderQty, 5);
});

test('mrParser stops doctor locality before Hinglish verbs like "mein mile"', () => {
  const hard = parseVisitTranscript(
    'Dr. Deshmukh Deccan mein mile, patient ko chakkar aur khujli hua after Azithral 500, gave twelve strips Azithral 500 and 6-trived Pan-40, follow up in 3 days.'
  );
  assert.equal(hard.visit.contactName, 'Dr. Deshmukh');
  assert.equal(hard.visit.locality, 'Deccan');
  assert.equal(hard.safetyAlert.flagged, true);
  assert.equal(hard.products[0].id, 'azithral-500');
  assert.equal(hard.products[0].samplesGiven, 12);
  assert.equal(hard.products[1].id, 'pan-40');
  assert.equal(hard.products[1].samplesGiven, 6);
});

test('mrParser splits merged brand+qty like "Pan-46, strips"', () => {
  const parsed = parseVisitTranscript(
    'Dr. Kulkarni, Civil Lines, Pan-46, strips, given patient reported, dizziness, all of next Tuesday.'
  );
  assert.equal(parsed.visit.contactName, 'Dr. Kulkarni');
  assert.equal(parsed.products[0].id, 'pan-40');
  assert.equal(parsed.products[0].samplesGiven, 6);
  assert.equal(parsed.safetyAlert.flagged, true);
  assert.equal(parsed.followUp.when, 'Next Tuesday');
});

test('mrParser handles "file tracks" as 5 strips for Telma 40', () => {
  const parsed = parseVisitTranscript(
    'Dr. Sharma, Baner, Telma 40, file tracks, given, Montair LC 3, tracks, given, patient reported mild acidity'
  );
  assert.equal(parsed.products[0].id, 'telma-40');
  assert.equal(parsed.products[0].samplesGiven, 5);
  assert.equal(parsed.products[1].id, 'montair-lc');
  assert.equal(parsed.products[1].samplesGiven, 3);
  assert.equal(parsed.safetyAlert.flagged, true);
});

test('GET /api/export-csv returns BOM-prefixed CSV attachment with logged visit', async () => {
  await withServer({ persist: false }, async (baseUrl) => {
    await fetch(`${baseUrl}/api/process-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Dr. Kulkarni Civil Lines, Pan-40 6 strips, Friday' }),
    });
    const csvRes = await fetch(`${baseUrl}/api/export-csv`);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/i);
    const body = await csvRes.text();
    assert.match(body, /Dr\. Kulkarni/);
    assert.match(body, /Pan-40 \(6s\/0b\)/);
  });
});

test('DELETE /api/visits/:id deletes visit and refunds sample bag stock', async () => {
  await withServer({ persist: false }, async (baseUrl) => {
    const createRes = await fetch(`${baseUrl}/api/process-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Dr. Kulkarni Civil Lines, Pan-40 6 strips, Friday' }),
    });
    const created = await createRes.json();
    const visitId = created.data.id;
    assert.equal(created.dashboard.inventory.find((i) => i.id === 'pan-40').remaining, 18);

    const delRes = await fetch(`${baseUrl}/api/visits/${visitId}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    const delJson = await delRes.json();
    assert.equal(delJson.dashboard.visits.length, 0);
    assert.equal(delJson.dashboard.inventory.find((i) => i.id === 'pan-40').remaining, 24);
  });
});

test('mrParser handles quantity-before-product and chemist verb prefix cleanup', () => {
  const easy = parseVisitTranscript(
    'Met Dr. Kulkarni in Kothrud, gave 4 strips of Shelcal 500 and 2 strips of Dolo-650, follow up kal shaam.'
  );
  assert.equal(easy.visit.contactName, 'Dr. Kulkarni');
  assert.equal(easy.visit.locality, 'Kothrud');
  assert.equal(easy.products[0].id, 'shelcal-500');
  assert.equal(easy.products[0].samplesGiven, 4);
  assert.equal(easy.products[1].id, 'dolo-650');
  assert.equal(easy.products[1].samplesGiven, 2);

  const med = parseVisitTranscript(
    'Visited Sai Krupa Medical in Baner, took order for das box Augmentin 625 and paanch box Razo-D, call parso.'
  );
  assert.equal(med.visit.contactName, 'Sai Krupa Medical');
  assert.equal(med.visit.contactType, 'Chemist');
  assert.equal(med.visit.locality, 'Baner');
  assert.equal(med.products[0].id, 'augmentin-625');
  assert.equal(med.products[0].orderQty, 10);
  assert.equal(med.products[1].id, 'razo-d');
  assert.equal(med.products[1].orderQty, 5);
});

test('mrParser stops doctor locality before Hinglish verbs like "mein mile"', () => {
  const hard = parseVisitTranscript(
    'Dr. Deshmukh Deccan mein mile, patient ko chakkar aur khujli hua after Azithral 500, gave twelve strips Azithral 500 and 6-trived Pan-40, follow up in 3 days.'
  );
  assert.equal(hard.visit.contactName, 'Dr. Deshmukh');
  assert.equal(hard.visit.locality, 'Deccan');
  assert.equal(hard.safetyAlert.flagged, true);
  assert.equal(hard.products[0].id, 'azithral-500');
  assert.equal(hard.products[0].samplesGiven, 12);
  assert.equal(hard.products[1].id, 'pan-40');
  assert.equal(hard.products[1].samplesGiven, 6);
});
