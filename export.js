"use strict";
let formats;
const output = $("output");

function showStep(step, error = "") {
  for (const id of ["settings", "recording", "ready"]) $(id).hidden = id !== step;
  $("failure").textContent = error;
  $("failure").hidden = !error;
}

function describeExport() {
  const video = $("format").value.startsWith("video");
  $("sizeRow").hidden = !video;
  const [w,h] = dimensions(clip.width, clip.height, $("size").value);
  const detail = w > clip.width || h > clip.height ? "Upscaled. No new detail is added. " : "";
  $("estimate").textContent = (video ? w + " × " + h + " pixels. " + detail : "Audio only. ") +
    "Allow about " + Math.ceil(clip.media.duration) + " seconds. Keep this tab visible.";
}
$("format").onchange = $("size").onchange = describeExport;
$("export").onclick = () => {
  if (!clip || pending || job) return message("Finish importing the file before exporting.");
  clip.media.pause();
  formats = formatsFor(clip.video && !!preview.captureStream);
  if (!formats.length) return message("This browser cannot record media. Try Chrome or Edge.");
  $("format").replaceChildren(...formats.map(([label, mime]) => new Option(label,mime)));
  $("size").replaceChildren(new Option("Source size (up to 4K)", ""));
  for (const [label, size] of [["HD",720],["Full HD",1080],["QHD",1440],["4K UHD",2160]]) {
    $("size").add(new Option(label + " • " + size + "p", size));
  }
  describeExport();
  showStep("settings");
  output.showModal();
};

function rewind(media) {
  if (media.currentTime === 0 && !media.seeking) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Couldn’t rewind this file.")), 6000);
    media.addEventListener("seeked", () => { clearTimeout(timer); resolve(); }, {once:true});
    media.currentTime = 0;
  });
}

function stopRecording(error = "") {
  if (!job) return;
  const session = job;
  session.error = error;
  clip.media.pause();
  if (session.recorder?.state === "recording") session.recorder.stop();
  else if (!session.started) finish(session);
}

// Chrome writes streaming WebM with no length. Add a duration to its compact
// Info block only when it uses the expected one millisecond timestamp scale.
// Other WebM layouts pass through unchanged.
async function addDuration(blob, seconds) {
  const bytes = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
  const match = (offset, sequence) => sequence.every((b,i) => bytes[offset+i] === b);
  const segment = bytes.findIndex((_,i) => match(i,[0x18,0x53,0x80,0x67]));
  if (segment < 0) return blob;
  const size = segment + 4;
  const streaming = match(size, [1,255,255,255,255,255,255,255]);
  if (!streaming && bytes[size] !== 255) return blob;
  const info = size + (streaming ? 8 : 1);
  if (!match(info,[0x15,0x49,0xa9,0x66])) return blob;
  const start = info + 5;
  const length = bytes[start-1] - 128;
  if (length < 7 || length > 115 || !match(start,[0x2a,0xd7,0xb1,0x83,0x0f,0x42,0x40])) return blob;
  const end = start + length;
  if (bytes.slice(start,end).some((_,i) => match(start+i,[0x44,0x89]))) return blob;
  const duration = new Uint8Array(11);
  duration.set([0x44,0x89,0x88]);
  new DataView(duration.buffer).setFloat64(3, seconds * 1000);
  bytes[start-1] += duration.length;
  return new Blob([bytes.slice(0,end),duration,blob.slice(end)], {type:blob.type});
}

async function finish(session) {
  if (job !== session || session.finishing) return;
  session.finishing = true;
  session.canvasStream?.getTracks().forEach(track => track.stop());
  clip.media.pause();
  clip.media.currentTime = session.position;
  let file = new Blob(session.chunks, {type:session.mime.split(";")[0]});
  if (!session.error && file.size && file.type.endsWith("/webm")) {
    try {
      file = await addDuration(file, clip.media.duration);
    } catch {
      session.error = "Couldn’t finalize this file. Try a smaller resolution.";
    }
  }
  job = null;
  if (session.error) return showStep("settings",session.error);
  if (!file.size) return showStep("settings","No frames were recorded. Try a smaller resolution.");
  downloadURL = URL.createObjectURL(file);
  $("download").href = downloadURL;
  $("download").download = clip.name.replace(/\.[^.]+$/, "").replace(/[^\w .()-]/g,"_") +
    " (LumaTune)." + session.extension;
  $("summary").textContent = session.label + " • " +
    (session.canvas ? session.canvas.width + " × " + session.canvas.height + " • " : "") +
    (file.size / 1048576).toFixed(2) + " MB";
  showStep("ready");
}

// Record from a separate canvas so the comparison divider never appears in the file.
$("start").onclick = async () => {
  if (job) return;
  const [label,mime,extension] = formats[$("format").selectedIndex];
  const media = clip.media;
  const session = {label,mime,extension,position:media.currentTime,chunks:[]};
  job = session;
  showStep("recording");
  $("progress").value = 0;
  $("status").textContent = "Preparing the recording…";
  try {
    await resumeAudio();
    if (job !== session) return;
    await rewind(media);
    if (job !== session) return;
    const stream = new MediaStream(mixer.record.stream.getAudioTracks());
    const options = {mimeType:mime, audioBitsPerSecond:192000};
    if (mime.startsWith("video")) {
      const canvas = document.createElement("canvas");
      [canvas.width,canvas.height] = dimensions(clip.width,clip.height,$("size").value);
      session.canvas = canvas;
      session.canvasStream = canvas.captureStream(30);
      stream.addTrack(session.canvasStream.getVideoTracks()[0]);
      options.videoBitsPerSecond = Math.max(3000000, canvas.width * canvas.height * 4);
    }
    const recorder = new MediaRecorder(stream,options);
    session.recorder = recorder;
    recorder.ondataavailable = event => { if (event.data.size) session.chunks.push(event.data); };
    recorder.onerror = () => {
      session.error = "The encoder stopped. Try WebM or a smaller resolution.";
      finish(session);
    };
    recorder.onstop = () => finish(session);
    render();
    await media.play();
    if (job !== session) return;
    recorder.start(1000);
    session.started = true;
    render();
  } catch {
    if (job !== session) return;
    session.error = "Couldn’t start recording. Try WebM or a smaller resolution in Chrome or Edge.";
    if (session.recorder?.state === "recording") session.recorder.stop();
    else finish(session);
  }
};
$("cancel").onclick = () => stopRecording("Export cancelled.");
document.addEventListener("visibilitychange", () => {
  if (job && document.hidden) stopRecording("Recording stopped because the tab was hidden. Keep it visible during export.");
});
output.onclose = () => {
  if (job) stopRecording("Export cancelled.");
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  downloadURL = null;
  $("download").removeAttribute("href");
};
importMedia();
