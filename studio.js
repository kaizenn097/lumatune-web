"use strict";
const $ = id => document.getElementById(id);
const preview = $("preview");
const demo = makeSample();
const values = {video: [...controls.video.presets.Vivid], audio: [0,0,0,0]};
let clip, mixer, tab = "video", compare = true, muted = false;
let pending, job, downloadURL, animation;
const hasFilters = "filter" in preview.getContext("2d");

function message(text = "") {
  $("message").hidden = !text;
  $("message").querySelector("span").textContent = text;
  $("dismiss").textContent = pending ? "Cancel" : "Dismiss";
}
$("dismiss").onclick = () => { pending?.abort(); message(); };

function clock(seconds) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2,"0");
}
function fill(range) {
  const fraction = (range.value - range.min) / (range.max - range.min);
  range.style.setProperty("--fill", fraction * 100 + "%");
}
function setIcon(id, icon, label) {
  $(id).querySelector("use").setAttribute("href", "#" + icon);
  $(id).setAttribute("aria-label",label);
}
function frame() {
  return clip.sample ? demo(clip.media.currentTime) : clip.media;
}
function render() {
  if (!clip || clip.media.readyState < 2) return;
  const media = clip.media;
  if (job?.canvas) {
    paint(job.canvas, frame(), values.video);
  } else if (!job && clip.video) {
    const split = compare ? Number($("wipe").value) / 100 : 0;
    paint(preview, frame(), values.video, split);
  } else if (!job) {
    waveform(preview, mixer?.meter);
  }
  $("now").textContent = clock(media.currentTime);
  $("seek").value = media.currentTime;
  fill($("seek"));
  if (job) {
    $("progress").value = media.currentTime / media.duration;
    $("status").textContent = "Recording " + Math.floor($("progress").value * 100) + "%. Keep this tab visible.";
  }
}
function tick() {
  cancelAnimationFrame(animation);
  const time = clip.media.currentTime;
  if (!job || job.lastTime === undefined || time - job.lastTime >= 1/32) {
    render();
    if (job) job.lastTime = time;
  }
  if (!clip.media.paused) animation = requestAnimationFrame(tick);
}

function syncSettings() {
  for (const [index, amount] of values[tab].entries()) {
    const slider = $("slider" + index);
    slider.value = amount;
    fill(slider);
    $("value" + index).textContent = (amount > 0 ? "+" : "") + amount + controls[tab].sliders[index][3];
  }
  for (const button of $("presets").children) {
    const preset = controls[tab].presets[button.textContent];
    button.setAttribute("aria-pressed", preset.every((v,i) => v === values[tab][i]));
  }
  mixer?.adjust(values.audio);
  render();
}

function buildPanel(next) {
  tab = next;
  $("videoTab").setAttribute("aria-pressed", tab === "video");
  $("audioTab").setAttribute("aria-pressed", tab === "audio");
  const area = $("controls");
  area.classList.remove("enter");
  area.getBoundingClientRect();
  area.classList.add("enter");
  $("presets").replaceChildren();
  $("sliders").replaceChildren();
  for (const [name, preset] of Object.entries(controls[tab].presets)) {
    const button = document.createElement("button");
    const thumb = document.createElement("canvas");
    thumb.width = 180;
    thumb.height = 116;
    if (tab === "video") {
      paint(thumb, frame(), preset);
    } else {
      const ctx = thumb.getContext("2d");
      ctx.fillStyle = "#111614";
      ctx.fillRect(0,0,180,116);
      ctx.fillStyle = "#bafa77";
      for (let i = 0; i < 19; i++) {
        const h = 8 + 60 * Math.abs(Math.sin(i * preset[1]) * Math.cos(i * preset[3] / 4));
        ctx.fillRect(16 + i*8, 58 - h/2, 4, h);
      }
    }
    button.append(thumb, name);
    button.onclick = () => { values[tab] = [...preset]; syncSettings(); };
    $("presets").append(button);
  }
  controls[tab].sliders.forEach(([name, min, max], index) => {
    const input = document.createElement("input");
    const label = document.createElement("label");
    const output = document.createElement("output");
    input.type = "range";
    input.min = min;
    input.max = max;
    input.id = label.htmlFor = "slider" + index;
    output.id = "value" + index;
    label.append(name,output);
    input.oninput = () => { values[tab][index] = Number(input.value); syncSettings(); };
    $("sliders").append(label, input);
  });
  syncSettings();
}
$("videoTab").onclick = () => buildPanel("video");
$("audioTab").onclick = () => buildPanel("audio");
$("reset").onclick = () => { values[tab].fill(0); syncSettings(); };

// Load a separate element first. A bad URL or unsupported file leaves the old clip intact.
function openMedia(url, signal) {
  return new Promise((resolve, reject) => {
    const media = document.createElement("video");
    media.playsInline = true;
    media.preload = "auto";
    const timer = setTimeout(() => fail("This file took too long to open."), 30000);
    const abort = () => fail("Import cancelled.");
    function cleanup() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      media.onerror = media.onloadeddata = null;
    }
    function fail(reason) {
      cleanup();
      media.removeAttribute("src");
      media.load();
      reject(new Error(reason));
    }
    signal?.addEventListener("abort", abort, {once:true});
    media.onerror = () => fail("This browser can’t play that file. Try an MP4, WebM, MP3 or WAV file.");
    media.onloadeddata = () => {
      const done = () => { cleanup(); resolve(media); };
      if (media.duration !== Infinity) return done();
      // Some recordings omit duration. Let the decoder find the last frame.
      media.addEventListener("seeked", () => {
        if (!media.currentTime) return done();
        media.addEventListener("seeked", done, {once:true});
        media.currentTime = 0;
      }, {once:true});
      media.currentTime = 1e9;
    };
    media.src = url;
  });
}

function replaceClip(media, blob, name, sample, url) {
  if (clip) {
    clip.media.pause();
    clip.media.removeAttribute("src");
    clip.media.load();
    URL.revokeObjectURL(clip.url);
  }
  const video = sample || media.videoWidth > 0;
  const width = media.videoWidth || 1280, height = media.videoHeight || 720;
  clip = {media, blob, name, url, sample, video, width, height};
  mixer?.attach(media);
  values.video = [...controls.video.presets.Vivid];
  values.audio.fill(0);
  const ratio = Math.min(1,1280 / Math.max(width,height));
  preview.width = Math.round(width * ratio);
  preview.height = Math.round(height * ratio);
  $("name").textContent = name;
  $("meta").textContent = (video ? width + " × " + height : "Audio") + "  •  " + clock(media.duration);
  $("duration").textContent = clock(media.duration);
  $("seek").max = media.duration;
  $("original").hidden = sample;
  $("videoTab").disabled = !video || !hasFilters;
  $("sampleTag").hidden = !sample;
  $("sample").hidden = sample;
  $("compare").hidden = !video || !hasFilters;
  $("wipe").value = 44;
  compare = video && hasFilters;
  setComparison();
  setIcon("toggle","play","Play");
  media.onplay = () => { setIcon("toggle","pause","Pause"); tick(); };
  media.onpause = () => { if (clip.media === media) setIcon("toggle","play","Play"); };
  media.onseeked = render;
  media.onerror = () => {
    if (clip.media !== media) return;
    if (job) stopRecording("The media could not be decoded.");
    else message("The media could not be decoded.");
  };
  media.onended = () => { render(); if (job) stopRecording(); };
  buildPanel(video && hasFilters ? "video" : "audio");
  if (!hasFilters && video) {
    values.video.fill(0);
    render();
    message("For video adjustments, open this app in Chrome or Edge. Audio controls are still available.");
  }
}

async function importMedia(file, link = "") {
  if (job || $("output").open) return;
  pending?.abort();
  const controller = new AbortController();
  const {signal} = controller;
  pending = controller;
  let url;
  const sample = !file && !link;
  const timeout = setTimeout(() => controller.abort("timeout"), 300000);
  try {
    let blob = file;
    let name = file?.name;
    if (link) {
      const address = new URL(link);
      if (!["https:", "http:"].includes(address.protocol) || address.username || address.password)
        throw new Error("Use a direct HTTP or HTTPS link without login details.");
      message("Getting the media file…");
      const response = await fetch(address, {signal, credentials:"omit", referrerPolicy:"no-referrer"});
      if (!response.ok) throw new Error("The source returned HTTP " + response.status + ". Check the link.");
      const type = response.headers.get("Content-Type")?.split(";")[0].toLowerCase() || "";
      if (type && !/^(video|audio)\//.test(type) && type !== "application/octet-stream") {
        await response.body?.cancel();
        throw new Error("This URL doesn’t point to a media file. Paste the direct file link.");
      }
      blob = await response.blob();
      name = address.pathname.split("/").pop() || "media";
    } else if (sample) {
      blob = sampleAudio();
      name = "Alpine dusk";
    }
    if (signal.aborted) return;
    if (!blob.size) throw new Error("This file is empty.");
    if (!sample) message("Opening media…");
    url = URL.createObjectURL(blob);
    const media = await openMedia(url, signal);
    if (signal.aborted) return;
    if (!Number.isFinite(media.duration) || !media.duration) {
      throw new Error("Choose a file with a known duration. Live streams aren’t supported.");
    }
    message();
    replaceClip(media, blob, name, sample, url);
    url = null;
  } catch (error) {
    if (signal.aborted && signal.reason !== "timeout") return;
    if (signal.aborted) message("Download timed out. Try a local file.");
    else if (link && error instanceof TypeError)
      message("Couldn’t fetch this link. Use a direct media URL that allows browser access, or import a file.");
    else message(error.message);
  } finally {
    clearTimeout(timeout);
    if (url) URL.revokeObjectURL(url);
    if (pending === controller) {
      pending = null;
      $("dismiss").textContent = "Dismiss";
    }
  }
}

$("import").onclick = () => $("file").click();
$("file").onchange = event => {
  const file = event.target.files[0];
  if (file) importMedia(file);
  event.target.value = "";
};
$("sample").onclick = () => importMedia();
document.ondragover = event => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  if (!document.querySelector("dialog[open]")) document.body.classList.add("dragging");
};
document.ondragleave = event => { if (!event.relatedTarget) document.body.classList.remove("dragging"); };
document.ondrop = event => {
  event.preventDefault();
  document.body.classList.remove("dragging");
  const file = event.dataTransfer.files[0];
  if (file && !document.querySelector("dialog[open]")) importMedia(file);
};

// Only save media the browser has actually loaded, never a remote HTML response.
$("original").onclick = () => {
  const link = document.createElement("a");
  link.href = clip.url;
  const suffix = clip.blob.type.split("/")[1]?.split(";")[0] || "";
  const ext = ({mpeg:"mp3",quicktime:"mov","x-wav":"wav"})[suffix] || suffix;
  const safe = clip.name.replace(/[^\w .()-]/g, "_");
  link.download = /\.(mp4|webm|mov|m4v|mp3|m4a|wav|ogg|flac|aac|opus|ogv|mkv)$/i.test(safe)
    ? safe : safe + "." + (/^(mp4|webm|mov|mp3|wav|ogg|flac|aac|opus)$/.test(ext) ? ext : "bin");
  link.click();
};

function setComparison() {
  $("comparison").hidden = !compare;
  const screen = $("screen");
  const pictureWidth = screen.clientHeight * preview.width / preview.height;
  $("comparison").style.width = Math.min(pictureWidth, screen.clientWidth) + "px";
  $("compare").setAttribute("aria-pressed", compare);
  $("comparison").style.setProperty("--pos", $("wipe").value + "%");
  render();
}
new ResizeObserver(setComparison).observe($("screen"));
$("compare").onclick = () => { compare = !compare; setComparison(); };
$("wipe").oninput = setComparison;
$("seek").oninput = () => { clip.media.currentTime = Number($("seek").value); fill($("seek")); };
$("full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $("player").requestFullscreen();
  } catch { message("Fullscreen isn’t available here."); }
};
$("mute").onclick = () => {
  muted = !muted;
  if (mixer) mixer.monitor.gain.value = muted ? 0 : 1;
  setIcon("mute", muted ? "quiet" : "volume", muted ? "Unmute preview" : "Mute preview");
};
async function resumeAudio() {
  if (!mixer) {
    mixer = makeMixer();
    mixer.attach(clip.media);
    mixer.adjust(values.audio);
    mixer.monitor.gain.value = muted ? 0 : 1;
  }
  await mixer.context.resume();
}
$("toggle").onclick = async () => {
  if (!clip || job) return;
  if (!clip.media.paused) return clip.media.pause();
  try {
    await resumeAudio();
    await clip.media.play();
  } catch { message("Playback failed. Try another format in Chrome or Edge."); }
};
document.onkeydown = event => {
  if (event.code === "Space" && !document.querySelector("dialog[open]") &&
      !event.target.closest("button,input,select,a")) {
    event.preventDefault();
    $("toggle").click();
  }
};
$("guide").onclick = () => $("help").showModal();
for (const button of document.querySelectorAll(".close")) {
  button.onclick = () => button.closest("dialog").close();
}
