// A small landscape and soundtrack keep the demo available offline.
function makeSample() {
  const width = 1280, height = 720, shore = 472;
  const scene = document.createElement("canvas");
  scene.width = width;
  scene.height = height;
  const pen = scene.getContext("2d");
  let seed = 25;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function gradient(top, bottom, colors) {
    const fill = pen.createLinearGradient(0, top, 0, bottom);
    colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
    return fill;
  }
  function circle(x, y, radius, color) {
    pen.fillStyle = color;
    pen.beginPath();
    pen.arc(x, y, radius, 0, 2 * Math.PI);
    pen.fill();
  }
  pen.fillStyle = gradient(0, shore, ["#274e79","#9186ae","#f79081","#ffbe70","#ffe8b3"]);
  pen.fillRect(0, 0, width, shore);
  const halo = pen.createRadialGradient(785, 256, 12, 785, 256, 380);
  halo.addColorStop(0, "#fffbb9");
  halo.addColorStop(.32, "#ffbf5680");
  halo.addColorStop(1, "#ff876000");
  circle(785, 256, 380, halo);
  for (let i = 0; i < 60; i++) {
    const x = random() * width, y = random() * 245;
    for (let j = 0; j < 28; j++) {
      pen.fillStyle = "#ffdfbb12";
      pen.fillRect(x + j * 4, y + random() * 6 - j / 3, random() * 109, random() * 2);
    }
  }
  circle(785, 256, 43, "#fffbd2");

  function pine(x, y, h) {
    pen.fillRect(x - h * .013, y - h, h * .026, h);
    for (let i = 2; i <= 16; i++) {
      const p = i / 17;
      const w = (.09 + random() * .08) * p * h;
      const top = y - h + p * h;
      pen.beginPath();
      pen.moveTo(x, top - h * .16);
      pen.lineTo(x - w, top);
      pen.lineTo(x, top - h * .04);
      pen.lineTo(x + w, top + random() * h * .03);
      pen.fill();
    }
  }

  // Subdivide the ridges to vary the silhouette at several scales.
  function ridge(points, color, treeSize = 0, snow = false) {
    const heights = [];
    function segment(x, y, end, next) {
      heights[x] = y;
      if (end - x <= 1) return;
      const mid = Math.floor((x + end) / 2);
      const center = (y + next) / 2 + (random() - .5) * Math.pow(end - x, .76);
      segment(x, y, mid, center);
      segment(mid, center, end, next);
    }
    for (let i = 1; i < points.length; i++) segment(...points[i-1], ...points[i]);
    pen.fillStyle = color;
    heights.forEach((y,x) => pen.fillRect(x, y, 1, shore - y + 1));
    if (snow) {
      for (let x = 0; x < width; x++) {
        const y = heights[x];
        if (y > 310) continue;
        const sunlit = heights[x + 4] > y;
        const length = (315 - y) * (.15 + random() * .66);
        pen.strokeStyle = sunlit ? "#ffdbac80" : "#adaec650";
        pen.beginPath();
        pen.moveTo(x, y);
        pen.lineTo(x - length * .38, y + length);
        pen.stroke();
      }
    }
    if (treeSize) heights.forEach((y,x) => {
      if (random() < .38) pine(x, y + 2, 2 + random() * treeSize);
    });
  }
  ridge([[0,220],[240,165],[440,312],[580,244],[780,350],[930,275],[1070,210],[1280,255]], "#ad7682");
  ridge([[0,250],[130,205],[184,224],[330,111],[445,255],[510,228],[638,340],[780,387],[1050,280],[1180,186],[1280,220]],
    gradient(140,410,["#443f6d","#63577b","#d08c79"]),0,true);
  ridge([[0,202],[135,320],[228,277],[350,340],[646,422],[870,385],[1020,322],[1280,246]],
    gradient(240,440,["#243965","#736084","#f1a374"]),9);
  ridge([[0,265],[260,382],[535,422],[633,448],[820,438],[956,390],[1080,348],[1280,316]],"#334267",10);
  ridge([[0,350],[306,436],[510,465],[815,472],[950,438],[1280,358]],"#152e49",21);
  ridge([[0,409],[320,464],[740,472],[880,472],[1180,445],[1280,428]],"#0a2235",12);
  for (let i = 0; i < 42; i++) {
    const x = random() * 220;
    pine(x, shore, (225 - x) * (.3 + random() * .85));
    pine(width - x * .65, shore, (225 - x) * (.25 + random() * .6));
  }
  const frame = document.createElement("canvas");
  frame.width = width;
  frame.height = height;
  const g = frame.getContext("2d");
  const ripples = Array.from({length: 400}, () => [random(),random(),random()]);
  function draw(time) {
    g.drawImage(scene, 0, 0);
    for (let y = 0; y < height - shore; y++) {
      const wave = Math.sin(y * 2.4 + time * 3) + Math.cos(y * .57 - time * 2);
      const offset = wave * (1 + y / 38);
      g.drawImage(scene, 0, shore - 2 - y * 1.22 + offset * .45, width, 1,
        offset - 18, shore + y, width + 36, 1);
    }
    g.fillStyle = gradient(shore, height, ["#2b7e8e66","#153f6388","#041727d9"]);
    g.fillRect(0,shore,width,height - shore);
    for (const [x,y,p] of ripples) {
      const shine = Math.abs(x - .61) < .016 + y * .075;
      g.fillStyle = shine ? "#ffce8377" : "#cff9ff22";
      g.fillRect(x * width + Math.sin(p * 47 + time * 2) * 13,shore + y * 242,3 + y * p * 46, .4 + p);
    }
    g.strokeStyle = "#322942";
    g.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const x = 855 + i * 34 - time * 25;
      const y = 118 + Math.sin(i * .8) * 27 + i * 6 - time * 4;
      const wing = 4 * Math.sin(time * 4 + i);
      g.beginPath();
      g.moveTo(x - 9,y + wing);
      g.quadraticCurveTo(x - 5,y - 3,x,y + 2);
      g.quadraticCurveTo(x + 5,y - 3,x + 9,y + wing);
      g.stroke();
    }
    return frame;
  }
  return draw;
}

// Write a short PCM WAV so the sample uses the same playback clock as imports.
function sampleAudio() {
  const rate = 44100, samples = rate * 8;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  function text(offset, value) {
    for (let i = 0; i < value.length; i++) view.setUint8(offset+i, value.charCodeAt(i));
  }
  text(0,"RIFF");
  view.setUint32(4,buffer.byteLength - 8,true);
  text(8,"WAVEfmt ");
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,1,true);
  view.setUint32(24,rate,true);
  view.setUint32(28,rate * 2,true);
  view.setUint16(32,2,true);
  view.setUint16(34,16,true);
  text(36,"data");
  view.setUint32(40,samples * 2,true);
  const notes = [220,330,440,554.37,293.66,440,554.37,659.25,246.94,370,493.88,587.33,220,330,415.3,554.37];
  for (let i = 0; i < samples; i++) {
    const t = i / rate;
    let value = .25 * Math.sin(2 * Math.PI * 110 * t);
    for (let j = 0; j < notes.length && j * .5 <= t; j++) {
      const age = t - j * .5;
      value += Math.sin(2 * Math.PI * notes[j] * age) * Math.exp(-age * 2) * Math.min(1,age * 30);
    }
    view.setInt16(44 + 2*i, value * 5100 * Math.min(1,t * 4,8 - t),true);
  }
  return new Blob([buffer], {type:"audio/wav"});
}
