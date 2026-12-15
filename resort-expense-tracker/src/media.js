import { useCallback, useEffect, useRef, useState } from 'react';

/* ------------------------------ Images ------------------------------ */

// Shrinks a photo in the browser so uploads are fast on mobile data and stay
// within the server's size limits. Returns { base64, previewUrl }.
export async function compressImage(file, maxDim = 1600, quality = 0.82) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('That file could not be read as an image.'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w = bitmap.width || bitmap.naturalWidth;
  const h = bitmap.height || bitmap.naturalHeight;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('That image could not be processed.');
  return { base64: await blobToBase64(blob), previewUrl: URL.createObjectURL(blob) };
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(blob);
  });
}

/* ------------------------------- Voice ------------------------------ */

// Browsers record in different formats (webm on Android and desktop, mp4 on iPhone).
// Converting to 16 kHz mono WAV makes every recording work with every speech service.
export async function blobToWavBase64(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const buf = await blob.arrayBuffer();
  const decoded = await new Promise((resolve, reject) => ctx.decodeAudioData(buf, resolve, reject));
  ctx.close?.();

  const rate = 16000;
  const frames = Math.max(1, Math.ceil(decoded.duration * rate));
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const off = new Offline(1, frames, rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  const pcm = rendered.getChannelData(0);

  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const writeStr = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  const bytes = new Uint8Array(view.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export const MAX_RECORD_SECONDS = 90;

export function recordingSupported() {
  return Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
}

// Hook: record from the microphone. status: idle | recording | recorded
export function useRecorder() {
  const [status, setStatus] = useState('idle');
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const recRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);

  const cleanupStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    clearInterval(timerRef.current);
  };

  const stop = useCallback(() => {
    if (recRef.current && recRef.current.state !== 'inactive') recRef.current.stop();
  }, []);

  const start = useCallback(async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        const b = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        cleanupStream();
        setBlob(b);
        setUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return URL.createObjectURL(b);
        });
        setStatus('recorded');
      };
      recRef.current = rec;
      rec.start();
      setSeconds(0);
      setStatus('recording');
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_RECORD_SECONDS) stop();
          return s + 1;
        });
      }, 1000);
    } catch (e) {
      cleanupStream();
      setStatus('idle');
      setError(
        e && e.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow it in your browser settings, then try again.'
          : 'Could not start the microphone on this device.'
      );
    }
  }, [stop]);

  const reset = useCallback(() => {
    cleanupStream();
    setBlob(null);
    setUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return '';
    });
    setSeconds(0);
    setStatus('idle');
    setError('');
  }, []);

  useEffect(() => () => cleanupStream(), []);

  return { status, seconds, blob, url, error, start, stop, reset };
}
