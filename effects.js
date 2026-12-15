// Presets use the same units as the sliders, in the same order.
const controls = {
  video: {
    sliders: [
      ["Brightness", -50, 50, "%"],
      ["Contrast", -50, 50, "%"],
      ["Saturation", -100, 100, "%"],
      ["Warmth", -50, 50, ""]
    ],
    presets: {
      Natural: [4, 6, 6, 0],
      Vivid: [6, 18, 38, 5],
      Cinema: [-3, 26, -16, -12]
    }
  },
  audio: {
    sliders: [
      ["Volume", -24, 12, " dB"],
      ["Bass", -12, 12, " dB"],
      ["Voice clarity", -12, 12, " dB"],
      ["Treble", -12, 12, " dB"]
    ],
    presets: {
      Speech: [2, -4, 5, 2],
      Music: [1, 4, 0, 3],
      Warm: [0, 5, 2, -2]
    }
  }
};

// Fit the long and short edges inside a landscape or portrait box.
function dimensions(width, height, resolution) {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  const limit = Number(resolution) || 2160;
  const scale = Math.min(limit / short, limit * 16 / 9 / long, resolution ? Infinity : 1);
  const even = n => Math.max(2, 2 * Math.round(n * scale / 2));
  return [even(width), even(height)];
}

// Preview and export share the same drawing path. Only the preview uses a split.
function paint(canvas, source, values, split = 0) {
  const ctx = canvas.getContext("2d");
  const {width, height} = canvas;
  const [light, contrast, color, warmth] = values;
  ctx.save();
  if (split) {
    ctx.drawImage(source, 0, 0, width, height);
    ctx.beginPath();
    ctx.rect(width * split, 0, width * (1 - split), height);
    ctx.clip();
  }
  ctx.filter = "brightness(" + (100 + light) + "%) contrast(" + (100 + contrast) +
    "%) saturate(" + (100 + color) + "%)";
  ctx.drawImage(source, 0, 0, width, height);
  if (warmth) {
    ctx.filter = "none";
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = warmth > 0 ? "#ff963e" : "#409dff";
    ctx.globalAlpha = Math.abs(warmth) / 100;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

// The monitor can be muted without silencing the recording.
function makeMixer() {
  const context = new AudioContext();
  function equalizer(type, hz) {
    const band = context.createBiquadFilter();
    band.type = type;
    band.frequency.value = hz;
    return band;
  }
  const bass = equalizer("lowshelf", 160);
  const voice = equalizer("peaking", 2700);
  const treble = equalizer("highshelf", 6500);
  const gain = context.createGain();
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 3;
  limiter.ratio.value = 15;
  const meter = context.createAnalyser();
  meter.fftSize = 512;
  const monitor = context.createGain();
  const record = context.createMediaStreamDestination();
  bass.connect(voice).connect(treble).connect(gain).connect(limiter).connect(meter);
  meter.connect(monitor).connect(context.destination);
  meter.connect(record);
  let input;
  return {
    context, meter, monitor, record,
    attach(media) {
      input?.disconnect();
      input = context.createMediaElementSource(media);
      input.connect(bass);
    },
    adjust([db, low, mid, high]) {
      const now = context.currentTime;
      gain.gain.setTargetAtTime(10 ** (db / 20), now, .012);
      bass.gain.setTargetAtTime(low, now, .012);
      voice.gain.setTargetAtTime(mid, now, .012);
      treble.gain.setTargetAtTime(high, now, .012);
    }
  };
}

function waveform(canvas, meter) {
  const ctx = canvas.getContext("2d");
  const {width, height} = canvas;
  const data = new Uint8Array(256);
  meter?.getByteFrequencyData(data);
  ctx.fillStyle = "#101614";
  ctx.fillRect(0, 0, width, height);
  const color = ctx.createLinearGradient(0,0,width,0);
  color.addColorStop(0, "#3ba38d");
  color.addColorStop(.5, "#c0f975");
  color.addColorStop(1, "#3ba38d");
  ctx.fillStyle = color;
  for (let i = 0; i < 113; i++) {
    const size = .025 + data[Math.abs(i-56)] / 370;
    ctx.fillRect(width * (.06 + i * .0078), (1-size)*height/2, width * .004, height * size);
  }
  ctx.fillStyle = "#b1b9b5";
  ctx.font = "24px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("AUDIO PREVIEW", width/2, height * .88);
}

function formatsFor(video) {
  if (!window.MediaRecorder) return [];
  const formats = [
    ["WebM video", "video/webm;codecs=vp8,opus", "webm"],
    ["MP4 video", "video/mp4;codecs=avc1.420034,mp4a.40.2", "mp4"],
    ["WebM audio", "audio/webm;codecs=opus", "webm"],
    ["M4A audio", "audio/mp4;codecs=mp4a.40.2", "m4a"],
    ["Ogg audio", "audio/ogg;codecs=opus", "ogg"]
  ];
  return formats.filter(([,mime]) => (video || mime.startsWith("audio")) && MediaRecorder.isTypeSupported(mime));
}
