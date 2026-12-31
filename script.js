(() => {
  'use strict';

  const $ = s => document.querySelector(s);
  let currentFile = null;
  let duration = 0;
  let startSec = 0;
  let endSec = 0;
  let rotDeg = 0;
  let flipH = false;
  let flipV = false;
  let ffmpeg = null;
  let rafId = null;
  let toastTimer = null;

  const video = $('#videoPreview');

  function showToast(msg, type = 'info') {
    const el = $('#quToast');
    el.textContent = msg;
    el.className = `qu-toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
  }

  function applyLivePreview() {
    const b = 1 + parseFloat($('#brightRange').value);
    const c = parseFloat($('#contrastRange').value);
    const flt = $('#filterOpt').value;
    let cssFilter = `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)})`;
    if (flt === 'grayscale') cssFilter += ' grayscale(1)';
    if (flt === 'sepia') cssFilter += ' sepia(0.85)';
    video.style.filter = cssFilter;
    video.style.transform = `rotate(${rotDeg}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`;
    video.playbackRate = parseFloat($('#speedOpt').value);
    $('#wmPreview').textContent = $('#watermarkInput').value.trim();
  }

  function updateTrimUI() {
    if (!duration) return;
    const lPct = (startSec / duration) * 100;
    const rPct = ((duration - endSec) / duration) * 100;
    $('#maskLeft').style.width = `${lPct}%`;
    $('#maskRight').style.width = `${rPct}%`;
    $('#trimWindow').style.left = `${lPct}%`;
    $('#trimWindow').style.right = `${rPct}%`;
    $('#handleLeft').style.left = `calc(${lPct}% - 0px)`;
    $('#handleRight').style.right = `calc(${rPct}% - 0px)`;
    $('#trimReadout').textContent = `${startSec.toFixed(2)}s — ${endSec.toFixed(2)}s (${(endSec - startSec).toFixed(2)}s)`;
  }

  function updatePlayhead() {
    if (!duration) return;
    const pct = Math.min(100, Math.max(0, (video.currentTime / duration) * 100));
    $('#playhead').style.left = `${pct}%`;
    $('#playheadReadout').textContent = `${video.currentTime.toFixed(2)}s`;
    if (!video.paused && video.currentTime >= endSec) {
      video.currentTime = startSec;
    }
    if (!video.paused) rafId = requestAnimationFrame(updatePlayhead);
  }

  async function buildFilmstrip(fileUrl) {
    const canvas = $('#filmstripCanvas');
    const strip = $('#timelineStrip');
    const w = strip.clientWidth || 720;
    const h = 96;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0c0f18';
    ctx.fillRect(0, 0, w, h);

    const offVid = document.createElement('video');
    offVid.src = fileUrl;
    offVid.muted = true;
    offVid.playsInline = true;
    await new Promise(res => { offVid.onloadedmetadata = res; offVid.onerror = res; });
    const d = offVid.duration || duration || 1;
    const frames = 10;
    const cellW = w / frames;

    for (let i = 0; i < frames; i++) {
      const t = (i / frames) * d;
      await new Promise(res => {
        const done = () => { offVid.removeEventListener('seeked', done); res(); };
        offVid.addEventListener('seeked', done);
        offVid.currentTime = Math.min(d - 0.05, Math.max(0, t));
      });
      try { ctx.drawImage(offVid, i * cellW, 0, cellW, h); } catch {}
    }
  }

  function loadVideoFile(file) {
    if (!file) return;
    currentFile = file;
    const url = URL.createObjectURL(file);
    video.src = url;
    $('#dropZone').style.display = 'none';
    $('#studioGrid').classList.add('active');
    video.onloadedmetadata = () => {
      duration = video.duration || 1;
      startSec = 0;
      endSec = duration;
      updateTrimUI();
      buildFilmstrip(url);
      showToast(`Loaded ${file.name}`, 'success');
    };
  }

  // Draggable trim handles
  function bindHandle(el, side) {
    el.addEventListener('pointerdown', e => {
      e.stopPropagation();
      const rect = $('#timelineStrip').getBoundingClientRect();
      const onMove = mv => {
        const ratio = Math.min(1, Math.max(0, (mv.clientX - rect.left) / rect.width));
        const sec = ratio * duration;
        if (side === 'left') {
          startSec = Math.max(0, Math.min(endSec - 0.25, sec));
          video.currentTime = startSec;
        } else {
          endSec = Math.min(duration, Math.max(startSec + 0.25, sec));
          video.currentTime = endSec;
        }
        updateTrimUI();
        updatePlayhead();
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }
  bindHandle($('#handleLeft'), 'left');
  bindHandle($('#handleRight'), 'right');

  $('#timelineStrip').addEventListener('click', e => {
    if (e.target.closest('.trim-handle') || !duration) return;
    const rect = $('#timelineStrip').getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    video.currentTime = ratio * duration;
    updatePlayhead();
  });

  video.addEventListener('play', () => { cancelAnimationFrame(rafId); rafId = requestAnimationFrame(updatePlayhead); });
  video.addEventListener('timeupdate', updatePlayhead);

  // Frame Grab PNG
  $('#frameGrabBtn').addEventListener('click', () => {
    if (!video.videoWidth) return showToast('Load a video first', 'error');
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    const ctx = c.getContext('2d');
    ctx.filter = video.style.filter || 'none';
    ctx.drawImage(video, 0, 0, c.width, c.height);
    c.toBlob(blob => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `frame-${video.currentTime.toFixed(2)}s.png`;
      a.click();
      showToast('Exported PNG frame', 'success');
    }, 'image/png');
  });

  // FFmpeg.wasm loader & export
  async function ensureFFmpeg() {
    if (ffmpeg) return ffmpeg;
    const { FFmpeg } = await import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js');
    const { toBlobURL } = await import('https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.1/dist/esm/index.js');
    ffmpeg = new FFmpeg();
    const startTs = performance.now();
    ffmpeg.on('progress', ({ progress }) => {
      const pct = Math.min(100, Math.max(0, Math.round((progress || 0) * 100)));
      const elapsed = (performance.now() - startTs) / 1000;
      const eta = pct > 3 ? ` · ETA ~${Math.max(1, Math.round((elapsed / pct) * (100 - pct)))}s` : '';
      $('#progressFill').style.width = `${pct}%`;
      $('#progressPct').textContent = `${pct}%`;
      $('#progressLabel').textContent = `Processing via FFmpeg.wasm${eta}`;
    });
    const useMT = window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
    const base = useMT
      ? 'https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@0.12.6/dist/esm'
      : 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm';
    const cfg = {
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm')
    };
    if (useMT) cfg.workerURL = await toBlobURL(`${base}/ffmpeg-core.worker.js`, 'text/javascript');
    await ffmpeg.load(cfg);
    return ffmpeg;
  }

  $('#exportBtn').addEventListener('click', async () => {
    if (!currentFile) return showToast('Select a video first', 'error');
    const fmt = $('#formatOpt').value;
    const box = $('#progressBox');
    box.classList.add('active');
    $('#exportBtn').disabled = true;
    $('#progressLabel').textContent = 'Initializing FFmpeg.wasm...';
    $('#progressFill').style.width = '5%';
    $('#progressPct').textContent = '5%';

    try {
      const ff = await ensureFFmpeg();
      const inName = 'input.' + (currentFile.name.split('.').pop() || 'mp4');
      await ff.writeFile(inName, new Uint8Array(await currentFile.arrayBuffer()));

      const args = ['-ss', startSec.toFixed(2), '-to', endSec.toFixed(2), '-i', inName];
      const outName = `output.${fmt}`;

      if (fmt === 'mp3') {
        args.push('-vn', '-acodec', 'libmp3lame', '-q:a', '2', outName);
      } else {
        const vf = [];
        const b = parseFloat($('#brightRange').value);
        const c = parseFloat($('#contrastRange').value);
        if (b !== 0 || c !== 1) vf.push(`eq=brightness=${b.toFixed(2)}:contrast=${c.toFixed(2)}`);
        const flt = $('#filterOpt').value;
        if (flt === 'grayscale') vf.push('hue=s=0');
        else if (flt === 'sepia') vf.push('colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131');

        const turns = ((rotDeg % 360) + 360) % 360;
        if (turns === 90) vf.push('transpose=1');
        else if (turns === 180) vf.push('transpose=1,transpose=1');
        else if (turns === 270) vf.push('transpose=2');
        if (flipH) vf.push('hflip');
        if (flipV) vf.push('vflip');

        const res = $('#resizeOpt').value;
        if (res !== 'original') vf.push(`scale=${res}`);

        const spd = parseFloat($('#speedOpt').value);
        if (spd !== 1) vf.push(`setpts=${(1 / spd).toFixed(3)}*PTS`);

        if (fmt === 'gif') {
          const gifChain = [...vf, 'fps=12,scale=480:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse'].join(',');
          args.push('-vf', gifChain, '-loop', '0', outName);
        } else {
          if (vf.length) args.push('-vf', vf.join(','));
          if ($('#muteCheck').checked) args.push('-an');
          else if (spd !== 1) args.push('-filter:a', `atempo=${spd}`);
          args.push(outName);
        }
      }

      await ff.exec(args);
      const data = await ff.readFile(outName);
      const mime = fmt === 'gif' ? 'image/gif' : fmt === 'mp3' ? 'audio/mpeg' : fmt === 'webm' ? 'video/webm' : 'video/mp4';
      const blob = new Blob([data.buffer], { type: mime });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `video-studio-${Date.now()}.${fmt}`;
      a.click();
      $('#progressFill').style.width = '100%';
      $('#progressPct').textContent = '100%';
      $('#progressLabel').textContent = 'Export complete!';
      showToast(`Exported ${outName}`, 'success');
    } catch (err) {
      $('#progressLabel').textContent = `Error: ${err.message || err}`;
      showToast('FFmpeg export failed — see status', 'error');
    } finally {
      $('#exportBtn').disabled = false;
    }
  });

  // Wiring
  $('#btnSelectMain').addEventListener('click', () => $('#fileInput').click());
  $('#loadAnotherBtn').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', e => loadVideoFile(e.target.files[0]));

  const dz = $('#dropZone');
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('dragover'); }));
  dz.addEventListener('drop', e => loadVideoFile(e.dataTransfer.files[0]));

  $('#brightRange').addEventListener('input', e => { $('#brightVal').textContent = (+e.target.value).toFixed(2); applyLivePreview(); });
  $('#contrastRange').addEventListener('input', e => { $('#contrastVal').textContent = (+e.target.value).toFixed(2); applyLivePreview(); });
  $('#filterOpt').addEventListener('change', applyLivePreview);
  $('#speedOpt').addEventListener('change', applyLivePreview);
  $('#watermarkInput').addEventListener('input', applyLivePreview);
  $('#rotBtn').addEventListener('click', () => { rotDeg = (rotDeg + 90) % 360; applyLivePreview(); });
  $('#flipHBtn').addEventListener('click', () => { flipH = !flipH; applyLivePreview(); });
  $('#flipVBtn').addEventListener('click', () => { flipV = !flipV; applyLivePreview(); });

  $('#resetEditsBtn').addEventListener('click', () => {
    $('#resizeOpt').value = 'original';
    $('#speedOpt').value = '1';
    $('#brightRange').value = 0; $('#brightVal').textContent = '0.00';
    $('#contrastRange').value = 1; $('#contrastVal').textContent = '1.00';
    $('#filterOpt').value = 'none';
    $('#watermarkInput').value = '';
    $('#muteCheck').checked = false;
    rotDeg = 0; flipH = false; flipV = false;
    startSec = 0; endSec = duration;
    applyLivePreview(); updateTrimUI();
    showToast('Modifications reset', 'info');
  });

  $('#switcherBtn').addEventListener('click', e => { e.stopPropagation(); $('#switcherMenu').classList.toggle('open'); });
  document.addEventListener('click', () => $('#switcherMenu').classList.remove('open'));
  $('#helpBtn').addEventListener('click', () => $('#helpModal').classList.add('open'));
  $('#closeHelpBtn').addEventListener('click', () => $('#helpModal').classList.remove('open'));
})();
