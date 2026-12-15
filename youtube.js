"use strict";

// This publishable key can only read the catalog entries allowed by the database.
const lookupUrl = "https://xrvobpxotmqjmlvllkbq.supabase.co/rest/v1/rpc/lumatune_sources";
const publicKey = "sb_publishable_6ucAg_nCfnfIs6UD3JGk7A_sgxCdoia";
const helperUrl = "http://127.0.0.1:48177/video";

function parseLink(input) {
  const raw = input.trim();
  const url = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
  if (url.username || url.password || !raw || (/^[a-z]+:/i.test(raw) && !/^https?:\/\//i.test(raw)))
    throw new Error("Use a web link without credentials.");
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./,"");
  const parts = url.pathname.split("/").filter(Boolean);
  const youtube = ["youtu.be","youtube.com","youtube-nocookie.com"].includes(host);
  if (!youtube) return {link:url.href};
  let id;
  if (host === "youtu.be") id = parts[0];
  else if (parts[0] === "watch") id = url.searchParams.get("v");
  else if (["shorts","live","embed","v"].includes(parts[0])) id = parts[1];
  if (!/^[\w-]{11}$/.test(id || "")) throw new Error("Paste a link to one YouTube video or Short.");
  return {id};
}

function safeFileLink(input) {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid source link.");
  return url.href;
}

function setupYouTube() {
  const dialog = $("youtube");
  let lookup, transfer, currentId, received;
  function error(message = "") {
    $("ytError").hidden = !message;
    $("ytError").textContent = message;
  }
  function releaseFile() {
    if (received) URL.revokeObjectURL($("saveVideo").href);
    received = null;
    $("saveVideo").removeAttribute("href");
    $("retrieved").hidden = true;
  }
  function showFile(file) {
    received = file;
    $("saveVideo").href = URL.createObjectURL(file);
    $("saveVideo").download = file.name;
    $("downloadName").textContent = file.name + " • " + (file.size / 1048576).toFixed(1) + " MB";
    $("retrieved").hidden = false;
    $("retrieved").scrollIntoView({block:"nearest"});
  }
  $("editVideo").onclick = () => {
    const file = received;
    dialog.close();
    importMedia(file);
  };
  function cancel() {
    transfer?.abort();
    transfer = null;
    $("transfer").hidden = true;
    dialog.querySelectorAll("#getVideo, .sourceRow button").forEach(b => b.disabled = false);
  }
  $("stopTransfer").onclick = cancel;
  dialog.onclose = () => {
    lookup?.abort();
    cancel();
    releaseFile();
    $("pin").value = "";
    $("embed").replaceChildren();
  };

  // A catalog file comes from its publisher. Personal jobs stay on loopback.
  async function receive(row = null) {
    if (transfer) return;
    releaseFile();
    error();
    const controller = new AbortController();
    transfer = controller;
    $("transfer").hidden = false;
    const progress = $("transferText");
    progress.textContent = row ? "Fetching the published file…" : "Preparing the best available file on this computer…";
    dialog.querySelectorAll("#getVideo, .sourceRow button").forEach(b => b.disabled = true);
    progress.scrollIntoView({block:"nearest"});
    try {
      const options = {signal:controller.signal, credentials:"omit", referrerPolicy:"no-referrer"};
      if (!row) {
        options.method = "POST";
        options.headers = {"Content-Type":"application/json","X-Luma-Pin":$("pin").value};
        options.body = JSON.stringify({id:currentId, limit:Number($("limit").value)});
        options.redirect = "error";
      }
      const response = await fetch(row ? safeFileLink(row.file_url) : helperUrl, options);
      if (!response.ok) {
        if (row) throw new Error("The mirror could not send the file. Try the source link.");
        const info = await response.json();
        throw new Error(info.error || "The helper could not prepare the video.");
      }
      const mime = response.headers.get("content-type")?.split(";")[0] || "";
      if (!["video/mp4","video/webm","video/x-matroska","application/octet-stream"].includes(mime))
        throw new Error("The download did not contain a supported video file.");
      const extension = mime === "video/webm" ? "webm" : mime === "video/x-matroska" ? "mkv" : "mp4";
      const filename = currentId + (row ? "-" + row.height + "p" : "") + "." + extension;
      const total = Number(response.headers.get("content-length"));
      let count = 0;
      const stream = response.body.pipeThrough(new TransformStream({
        transform(chunk, pipe) {
          count += chunk.byteLength;
          progress.textContent = "Receiving " + (total ? Math.floor(count * 100 / total) + "%" :
            Math.ceil(count / 1048576) + " MB") + "…";
          pipe.enqueue(chunk);
        }
      }));
      const blob = await new Response(stream).blob();
      if (!blob.size || (total && count !== total)) throw new Error("The transfer was incomplete. Please retry.");
      if (!controller.signal.aborted) showFile(new File([blob],filename,{type:mime}));
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof TypeError) {
        error(row ? "This mirror blocked browser import. Open the file link and use Save video as." :
          "Can’t reach the helper. Start it on this computer and allow this site to reach the local network.");
      } else error(e.message);
    } finally {
      if (transfer === controller) cancel();
    }
  }
  $("pair").onsubmit = event => { event.preventDefault(); receive(); };

  function listSources(rows) {
    $("lookup").textContent = rows.length ? rows[0].title :
      "No publisher download is listed. Use your own original file or a paired helper for permitted downloads.";
    for (const row of rows) {
      const group = document.createElement("div");
      group.className = "line sourceRow";
      const quality = document.createElement("strong");
      quality.textContent = row.height === 2160 ? "4K • 2160p" : row.height + "p";
      const link = document.createElement("a");
      link.href = safeFileLink(row.file_url);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "File link";
      const button = document.createElement("button");
      button.className = "primary";
      button.textContent = "Get file";
      button.disabled = Boolean(transfer);
      button.onclick = () => receive(row);
      group.append(quality, link, button);
      $("matches").append(group);
    }
    if (!rows.length) return;
    $("credit").hidden = false;
    $("credit").textContent = rows[0].credit;
    $("credit").href = safeFileLink(rows[0].source_url);
  }

  async function openYouTube(id) {
    pending?.abort();
    clip?.media.pause();
    message();
    error();
    currentId = id;
    $("matches").replaceChildren();
    $("credit").hidden = true;
    $("personal").open = false;
    $("lookup").textContent = "Checking published downloads…";
    $("watch").href = "https://www.youtube.com/watch?v=" + id;
    const player = document.createElement("iframe");
    player.title = "YouTube preview";
    player.src = "https://www.youtube-nocookie.com/embed/" + id;
    player.referrerPolicy = "strict-origin-when-cross-origin";
    player.allowFullscreen = true;
    player.allow = "encrypted-media; picture-in-picture; fullscreen";
    if (location.protocol === "file:") {
      $("embed").textContent = "Use Watch on YouTube for playback from a local file.";
    } else $("embed").replaceChildren(player);
    dialog.showModal();
    const controller = new AbortController();
    lookup = controller;
    const timeout = setTimeout(() => controller.abort("timeout"), 12000);
    try {
      const response = await fetch(lookupUrl,{
        method:"POST", credentials:"omit", signal:controller.signal,
        headers:{"Content-Type":"application/json", apikey:publicKey},
        body:JSON.stringify({clip_id:id})
      });
      if (!response.ok) throw new Error("Lookup failed");
      const rows = await response.json();
      if (lookup === controller && dialog.open) listSources(rows);
    } catch {
      if (lookup === controller && dialog.open)
        $("lookup").textContent = "The file catalog is unavailable. Try again later or use your paired helper.";
    } finally { clearTimeout(timeout); }
  }
  $("linkForm").onsubmit = event => {
    event.preventDefault();
    try {
      const {id,link} = parseLink($("url").value);
      if (id) openYouTube(id);
      else importMedia(null,link);
    } catch (e) { message(e instanceof TypeError ? "Paste a valid media link." : e.message); }
  };
  $("example").onclick = () => {
    $("url").value = "https://youtu.be/aqz-KE-bpKQ";
    $("linkForm").requestSubmit();
  };
}
if (typeof document !== "undefined") setupYouTube();
if (typeof module !== "undefined") module.exports = {parseLink,safeFileLink};
