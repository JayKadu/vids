import { useEffect, useRef, useState } from "react";

// Decoded mono channel data, cached per audio URL so zooming (which just
// changes render width) never re-fetches or re-decodes the same clip.
const channelCache = new Map();
let sharedCtx = null;

function getAudioContext() {
  if (!sharedCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    sharedCtx = new Ctx();
  }
  return sharedCtx;
}

async function loadChannelData(url) {
  if (channelCache.has(url)) return channelCache.get(url);
  try {
    const res = await fetch(url);
    const arrayBuffer = await res.arrayBuffer();
    const audioBuffer = await getAudioContext().decodeAudioData(arrayBuffer);
    const data = audioBuffer.getChannelData(0);
    channelCache.set(url, data);
    return data;
  } catch {
    channelCache.set(url, null);
    return null;
  }
}

// Renders the real decoded waveform of an audio clip onto a canvas.
export default function Waveform({
  src,
  width,
  height = 28,
  color = "#3b82f6",
  className = "",
}) {
  const canvasRef = useRef(null);
  const [channelData, setChannelData] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setChannelData(null);
    if (src) {
      loadChannelData(src).then((data) => {
        if (!cancelled) setChannelData(data);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [src]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    if (!channelData) return;

    const barWidth = 2;
    const gap = 1;
    const numBars = Math.max(1, Math.floor(width / (barWidth + gap)));
    const samplesPerBar = Math.max(1, Math.floor(channelData.length / numBars));
    const mid = height / 2;

    ctx.fillStyle = color;
    for (let i = 0; i < numBars; i++) {
      const start = i * samplesPerBar;
      let peak = 0;
      for (let j = 0; j < samplesPerBar; j += 4) {
        const v = Math.abs(channelData[start + j] || 0);
        if (v > peak) peak = v;
      }
      const barHeight = Math.max(1.5, peak * height);
      ctx.fillRect(i * (barWidth + gap), mid - barHeight / 2, barWidth, barHeight);
    }
  }, [channelData, width, height, color]);

  return <canvas ref={canvasRef} className={className} />;
}
