const $ = id => document.getElementById(id);
const canvas = $('preview'), ctx = canvas.getContext('2d');
const state = { photos: [], selected: 0, mood: 'sunlight', playing: false, time: 0, exporting: false, aiBusy: false, loading: false };
let raf, previousTime = 0, toastTimer, videoURL, worker, aiTimer, aiPhotoId, exportCancel;
const MAX_PHOTOS = 6, MAX_FILE = 15 * 1024 * 1024;
const supportedMime = typeof MediaRecorder !== 'undefined' ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)) : null;
const totalTime = () => state.photos.length * Number($('duration').value);
const stamp = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const say = message => { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 6500); };
const imageFrom = src => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('This image could not be opened. Try a JPG or PNG.')); img.src = src; });
function safeName() { return ($('name').value.trim() || 'our-memories').replace(/[^\p{L}\p{N}\-_ ]/gu, '').slice(0, 40) || 'our-memories'; }
function download(blob, filename) { const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
function modified() { if (videoURL) { URL.revokeObjectURL(videoURL); videoURL = null; } $('download-again').hidden = true; }
function update() {
  const has = state.photos.length > 0, locked = state.exporting || state.loading;
  $('empty-state').hidden = has;
  $('photo-count').textContent = `${state.photos.length} / ${MAX_PHOTOS} photos`;
  $('caption-label').hidden = !has;
  $('caption').value = state.photos[state.selected]?.caption || '';
  $('export').disabled = !has || !$('consent').checked || !supportedMime || locked || state.aiBusy;
  $('save-image').disabled = !has || !$('consent').checked || locked;
  $('save-project').disabled = !has || locked;
  $('play').disabled = !has || locked;
  $('seek').disabled = !has || locked;
  $('ai-button').disabled = !has || state.aiBusy || locked;
  $('ai-button').textContent = state.photos[state.selected]?.foreground ? 'Rebuild depth for this photo' : 'Bring depth to this photo';
  $('time').textContent = `${stamp(state.time)} / ${stamp(totalTime())}`;
  $('preview-caption').textContent = state.photos.some(p => p.foreground) ? 'Photo-based keepsake · AI-assisted depth motion' : 'Real photos. Your words. A little movement.';
  $('char-count').textContent = `${$('memory').value.length} / 160`;
  if (!supportedMime) $('export-hint').textContent = 'Video export is unavailable in this browser. Save an image, or open this studio in a recent Chrome or Edge browser.';
  draw(state.time);
}
function photoList() {
  $('photo-list').replaceChildren();
  state.photos.forEach((photo, index) => {
    const item = document.createElement('div'); item.className = 'photo-item';
    const thumb = document.createElement('button'); thumb.type = 'button'; thumb.className = 'photo-thumb' + (index === state.selected ? ' active' : ''); thumb.setAttribute('aria-label', `Select photo ${index + 1}`); thumb.setAttribute('aria-pressed', String(index === state.selected));
    const img = document.createElement('img'); img.src = photo.src; img.alt = `Memory ${index + 1}`; thumb.append(img);
    thumb.onclick = () => { if (state.exporting) return; pause(); state.selected = index; state.time = index * Number($('duration').value); photoList(); update(); };
    item.append(thumb); const controls = document.createElement('div'); controls.className = 'photo-controls';
    [['‹', 'Move earlier', -1], ['×', 'Remove photo', 0], ['›', 'Move later', 1]].forEach(([symbol, title, delta]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = symbol; b.setAttribute('aria-label', `${title} ${index + 1}`); b.disabled = state.exporting || state.aiBusy || (delta === -1 && index === 0) || (delta === 1 && index === state.photos.length - 1);
      b.onclick = () => { pause(); if (delta) [state.photos[index], state.photos[index + delta]] = [state.photos[index + delta], state.photos[index]]; else state.photos.splice(index, 1); state.selected = Math.max(0, Math.min(delta ? index + delta : index, state.photos.length - 1)); state.time = state.selected * Number($('duration').value); modified(); photoList(); update(); };
      controls.append(b);
    }); item.append(controls); $('photo-list').append(item);
  });
}
async function preparePhoto(src, caption = '') {
  const img = await imageFrom(src);
  if (img.naturalWidth * img.naturalHeight > 80000000) throw new Error('This photo is too large. Please resize it before adding it.');
  const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const resized = document.createElement('canvas'); resized.width = Math.max(1, Math.round(img.naturalWidth * scale)); resized.height = Math.max(1, Math.round(img.naturalHeight * scale));
  resized.getContext('2d').drawImage(img, 0, 0, resized.width, resized.height);
  const data = resized.toDataURL('image/jpeg', .9);
  return { id: crypto.randomUUID(), src: data, img: await imageFrom(data), caption: String(caption).slice(0, 80), foreground: null };
}
async function addFiles(files) {
  if (state.exporting || state.loading || state.aiBusy) return;
  state.loading = true; pause(); update(); let added = 0, errors = [];
  try {
    for (const file of files) {
      if (state.photos.length >= MAX_PHOTOS) { errors.push('Your film can contain up to 6 photos.'); break; }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { errors.push('Please use JPG, PNG or WebP images.'); continue; }
      if (file.size > MAX_FILE) { errors.push('Each photo must be under 15 MB.'); continue; }
      const url = URL.createObjectURL(file);
      try { const photo = await preparePhoto(url); state.photos.push(photo); state.selected = state.photos.length - 1; added++; }
      catch (error) { errors.push(error.message); }
      finally { URL.revokeObjectURL(url); }
    }
  } finally { state.loading = false; $('photos').value = ''; state.time = state.selected * Number($('duration').value); modified(); photoList(); update(); }
  say(errors.length ? [...new Set(errors)].join(' ') : `${added} ${added === 1 ? 'memory' : 'memories'} added. Your photos stay on this device.`);
}
$('photos').onchange = e => addFiles(e.target.files);
$('dropzone').ondragover = e => { e.preventDefault(); $('dropzone').classList.add('dragover'); };
$('dropzone').ondragleave = () => $('dropzone').classList.remove('dragover');
$('dropzone').ondrop = e => { e.preventDefault(); $('dropzone').classList.remove('dragover'); addFiles(e.dataTransfer.files); };
$('dropzone').tabIndex = 0; $('dropzone').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('photos').click(); } };
async function demo() {
  if (state.exporting || state.loading || state.aiBusy) return;
  if (state.photos.length && !confirm('Replace your current photos and text with the sample project? Save your project first if you want to keep it.')) return;
  state.loading = true; pause(); update();
  try {
    const photos = await Promise.all([preparePhoto('./assets/dog.jpg', 'Always my favorite hello.'), preparePhoto('./assets/cat.jpg', 'You made the ordinary feel like home.')]);
    state.photos = photos; state.selected = 0; state.time = 0; $('name').value = 'Our little companions'; $('years').value = 'All the little moments'; $('memory').value = 'For every sunny spot, every quiet afternoon, and every moment you made brighter.'; $('consent').checked = false; modified(); photoList(); say('Sample photos loaded. These are illustrative memories.');
  } catch { say('Sample photos could not load. Please add your own photos.'); }
  finally { state.loading = false; update(); $('studio').scrollIntoView({behavior:'smooth'}); }
}
['try-demo','sample-button','preview-demo'].forEach(id => $(id).onclick = demo);
function dimensions() {
  const sizes = {portrait:[720,900],square:[800,800],wide:[1280,720]};
  [canvas.width,canvas.height] = sizes[$('format').value];
  $('canvas-wrap').style.aspectRatio = `${canvas.width}/${canvas.height}`;
}
function drawCover(image, zoom, dx = 0, dy = 0) {
  const scale = Math.max(canvas.width / image.width, canvas.height / image.height) * zoom;
  const w = image.width * scale, h = image.height * scale;
  ctx.drawImage(image, (canvas.width - w) / 2 + dx, (canvas.height - h) / 2 + dy, w, h);
}
function fitText(text, max, fontSize, family) { let size = fontSize; do { ctx.font = `${size}px ${family}`; if (ctx.measureText(text).width <= max) break; size--; } while (size > 15); return size; }
function lines(text, max, limit = 3) {
  // Character-aware wrapping also supports languages without spaces.
  const out = []; let line = '';
  for (const char of Array.from(text)) { if (char === '\n' || ctx.measureText(line + char).width > max) { out.push(line.trim()); line = char === '\n' ? '' : char; } else line += char; }
  if (line) out.push(line.trim());
  if (out.length > limit) { out.length = limit; let last = out[limit - 1]; while (ctx.measureText(last + '…').width > max) last = last.slice(0,-1); out[limit - 1] = last + '…'; }
  return out;
}
function draw(time) {
  const w = canvas.width, h = canvas.height; ctx.clearRect(0,0,w,h); ctx.fillStyle = '#e9e4ef'; ctx.fillRect(0,0,w,h);
  if (!state.photos.length) return;
  const duration = Number($('duration').value), index = Math.min(state.photos.length - 1, Math.floor(Math.max(0,time) / duration));
  const photo = state.photos[index], phase = Math.min(1, (time - index * duration) / duration);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches && !state.exporting;
  const zoom = reduced ? 1.07 : 1.05 + phase * .045;
  ctx.save(); ctx.filter = state.mood === 'film' ? 'grayscale(1) contrast(.96)' : state.mood === 'moonlight' ? 'saturate(.72) brightness(.9)' : 'saturate(.9) sepia(.08)';
  drawCover(photo.img,zoom,(reduced ? 0 : (phase-.5)*w*.012));
  if(photo.foreground) drawCover(photo.foreground,zoom,(reduced ? 0 : Math.sin(phase*Math.PI*2)*w*.009),(reduced ? 0 : Math.cos(phase*Math.PI*2)*h*.004));
  ctx.restore();
  ctx.fillStyle = state.mood === 'moonlight' ? 'rgba(40,35,79,.15)' : state.mood === 'sunlight' ? 'rgba(240,202,143,.07)' : 'rgba(52,41,31,.08)'; ctx.fillRect(0,0,w,h);
  const shade = ctx.createLinearGradient(0,h*.3,0,h); shade.addColorStop(0,'rgba(17,14,25,0)'); shade.addColorStop(1,'rgba(17,14,25,.8)'); ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
  const topShade = ctx.createLinearGradient(0,0,0,h*.3); topShade.addColorStop(0,'rgba(25,20,33,.3)');topShade.addColorStop(1,'transparent');ctx.fillStyle=topShade;ctx.fillRect(0,0,w,h*.3);
  ctx.textAlign='center'; ctx.fillStyle='#fff'; const base = Math.min(w,h);
  ctx.font=`${base*.018}px sans-serif`;ctx.fillText('A LOVE THAT STAYS',w/2,h*.065);
  const name = $('name').value.trim() || 'Always in my heart';
  fitText(name,w*.84,base*.06,'Georgia, serif');ctx.fillText(name,w/2,h*.745);
  if($('years').value.trim()){ctx.font=`${base*.019}px sans-serif`;ctx.fillStyle='#eeeaed';ctx.fillText($('years').value.trim(),w/2,h*.79);}
  const caption = photo.caption || $('memory').value.trim() || 'Thank you for all the little moments.';
  ctx.fillStyle='#f5f0f3';ctx.font=`${base*.026}px Georgia, serif`;const wrapped=lines(caption,w*.80,3);wrapped.forEach((line,i)=>ctx.fillText(line,w/2,h*.85+i*base*.038));
  ctx.strokeStyle='rgba(255,255,255,.22)';ctx.strokeRect(w*.032,h*.026,w*.936,h*.948);
  if(!reduced){const fade = Math.min(1,phase*duration/.45,(1-phase)*duration/.45); if(fade<1){ctx.fillStyle=`rgba(30,25,38,${(1-fade)*.45})`;ctx.fillRect(0,0,w,h);}}
  if (!state.exporting) { $('time').textContent=`${stamp(time)} / ${stamp(totalTime())}`; $('seek').value=totalTime()?time/totalTime()*1000:0; }
}
function pause() { state.playing=false;cancelAnimationFrame(raf);$('play').textContent='▶';$('play').setAttribute('aria-label','Play preview'); }
function tick(now) { if(!state.playing)return;state.time += (now-previousTime)/1000;previousTime=now;if(state.time>=totalTime()){state.time=0;pause();}draw(state.time);if(state.playing)raf=requestAnimationFrame(tick); }
$('play').onclick=()=>{if(state.playing)pause();else{state.playing=true;previousTime=performance.now();$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Pause preview');raf=requestAnimationFrame(tick);}};
$('seek').oninput=()=>{pause();state.time=Number($('seek').value)/1000*Math.max(0,totalTime()-.001);draw(state.time);};
['name','years','memory','duration','music','consent'].forEach(id=>$(id).addEventListener('input',()=>{state.time=Math.min(state.time,Math.max(0,totalTime()-.001));modified();update();}));
$('caption').oninput=()=>{if(state.photos[state.selected])state.photos[state.selected].caption=$('caption').value;modified();draw(state.time);};
$('format').onchange=()=>{dimensions();modified();draw(state.time);};
document.querySelectorAll('[data-mood]').forEach(b=>b.onclick=()=>{state.mood=b.dataset.mood;document.querySelectorAll('[data-mood]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b));});modified();draw(state.time);});
$('save-image').onclick=()=>canvas.toBlob(blob=>{if(blob)download(blob,`${safeName()}-memory.png`);else say('Image export failed. Please try another photo.');},'image/png');
$('save-project').onclick=()=>{const data={version:1,name:$('name').value,years:$('years').value,memory:$('memory').value,mood:state.mood,format:$('format').value,duration:Number($('duration').value),music:$('music').checked,photos:state.photos.map(p=>({src:p.src,caption:p.caption}))};download(new Blob([JSON.stringify(data)],{type:'application/json'}),`${safeName()}-still-here.json`);say('Project saved with your photos and words. AI depth can be regenerated when reopened.');};
$('open-project-label').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('open-project').click();}};
$('open-project').onchange=async e=>{
  const file=e.target.files[0];if(!file||state.exporting||state.aiBusy||state.loading)return;
  if(file.size>45*1024*1024){say('That project is too large (45 MB maximum).');e.target.value='';return;}
  if(state.photos.length&&!confirm('Replace your current project? Save it first if you want to keep it.')){e.target.value='';return;}
  state.loading=true;pause();update();
  try{const data=JSON.parse(await file.text());if(data.version!==1||!Array.isArray(data.photos)||!data.photos.length||data.photos.length>MAX_PHOTOS)throw Error('Invalid project');
    const photos=[];for(const p of data.photos){if(typeof p.src!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.src))throw Error('Invalid photo');photos.push(await preparePhoto(p.src,p.caption||''));}
    state.photos=photos;state.selected=0;state.time=0;
    for(const [id,max] of [['name',32],['years',28],['memory',160]])$(id).value=String(data[id]||'').slice(0,max);
    state.mood=['sunlight','moonlight','film'].includes(data.mood)?data.mood:'sunlight';
    document.querySelectorAll('[data-mood]').forEach(x=>{x.classList.toggle('active',x.dataset.mood===state.mood);x.setAttribute('aria-pressed',String(x.dataset.mood===state.mood));});
    $('format').value=['portrait','square','wide'].includes(data.format)?data.format:'portrait';$('duration').value=[4,6,8].includes(data.duration)?String(data.duration):'6';$('music').checked=Boolean(data.music);$('consent').checked=false;
    dimensions();modified();photoList();say('Your memories are back. Welcome.');
  }catch{say('This file could not be opened. Choose a Still Here project (.json). Your existing project was kept.');}
  finally{state.loading=false;e.target.value='';update();}
};
function stopAI(message='AI processing canceled. Your regular film is ready to use.') { worker?.terminate();worker=null;clearTimeout(aiTimer);state.aiBusy=false;$('ai-cancel').hidden=true;$('ai-status').textContent=message;photoList();update(); }
$('ai-cancel').onclick=()=>stopAI();
$('ai-button').onclick=()=>{
  const photo=state.photos[state.selected];if(!photo||state.aiBusy)return;
  state.aiBusy=true;aiPhotoId=photo.id;$('ai-cancel').hidden=false;$('ai-status').textContent='Preparing the local AI model. Your photo is not uploaded…';update();photoList();
  try{worker ||= new Worker(new URL('./depth-worker.js',import.meta.url),{type:'module'});
    worker.onmessage=e=>{const {type,message,data,width,height}=e.data;if(type==='status'){$('ai-status').textContent=message;return;}if(type==='error'){stopAI('AI could not run on this device or network. You can still export a regular film.');say(message);return;}if(type==='depth'){
      const p=state.photos.find(p=>p.id===aiPhotoId);if(p){const mask=document.createElement('canvas');mask.width=width;mask.height=height;const mc=mask.getContext('2d');const pixels=mc.createImageData(width,height);for(let i=0;i<data.length;i++){const a=Math.min(255,Math.max(0,(data[i]-110)*3));pixels.data[i*4]=255;pixels.data[i*4+1]=255;pixels.data[i*4+2]=255;pixels.data[i*4+3]=a;}mc.putImageData(pixels,0,0);const fg=document.createElement('canvas');fg.width=p.img.width;fg.height=p.img.height;const fc=fg.getContext('2d');fc.drawImage(p.img,0,0);fc.globalCompositeOperation='destination-in';fc.drawImage(mask,0,0,fg.width,fg.height);p.foreground=fg;}
      clearTimeout(aiTimer);state.aiBusy=false;$('ai-cancel').hidden=true;$('ai-status').textContent='Depth motion is ready for this photo. Press play to see the subtle effect.';modified();photoList();update();say('AI depth is ready. Your photo stayed on this device.');
    }};
    worker.onerror=()=>stopAI('AI could not load. Check your connection or continue with the regular film.');
    worker.postMessage({src:photo.src});aiTimer=setTimeout(()=>stopAI('AI took too long on this device. Try again, or use the regular film.'),240000);
  }catch{stopAI('AI is unavailable in this browser. The regular film editor still works.');}
};
$('clear').onclick=()=>{if(state.exporting||state.loading)return;if(state.photos.length&&!confirm('Clear your photos and words from this tab? Download a project first if you want to keep them.'))return;stopAI('Optional model download (~30 MB + runtime). No API key or payment.');pause();state.photos=[];state.selected=0;state.time=0;['name','years','memory','caption'].forEach(id=>$(id).value='');$('consent').checked=false;modified();photoList();update();say('Your project has been cleared from this tab.');};
function lockEditor(locked){$('editor').inert=locked;$('consent').disabled=locked;$('try-demo').disabled=locked;$('preview-demo').disabled=locked;}
function soundtrack(audio,destination,seconds){
  const master=audio.createGain();master.gain.value=.15;master.connect(destination);
  const chords=[[220,277.18,329.63],[174.61,220,261.63],[196,246.94,293.66],[164.81,220,261.63]];
  for(let t=0;t<seconds;t+=4){const chord=chords[Math.floor(t/4)%chords.length];chord.forEach((freq,i)=>{const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=freq;const start=audio.currentTime+t+i*.12,stop=Math.min(audio.currentTime+seconds,start+4.6);g.gain.setValueAtTime(0,start);g.gain.linearRampToValueAtTime(.16,start+.65);g.gain.exponentialRampToValueAtTime(.001,Math.max(start+.7,stop));o.connect(g);g.connect(master);o.start(start);o.stop(stop+.05);});}
}
async function exportFilm(){
  if(!state.photos.length||!$('consent').checked||state.exporting||!supportedMime)return;
  pause();state.exporting=true;modified();lockEditor(true);update();$('export-progress').hidden=false;$('progress').value=0;$('export-status').textContent='Preparing your film… Keep this tab visible.';
  let stream,recorder,audio,cancelled=false,timer,visibilityHandler,recorderFailure;const chunks=[];const seconds=totalTime();
  try{
    draw(0);stream=canvas.captureStream(30);
    if($('music').checked){const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('Audio is unavailable. Turn off the soundtrack and try again.');audio=new Audio();await audio.resume();const dest=audio.createMediaStreamDestination();soundtrack(audio,dest,seconds);dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));}
    recorder=new MediaRecorder(stream,{mimeType:supportedMime,videoBitsPerSecond:4000000});
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    const done=new Promise(resolve=>{recorder.onstop=resolve;recorder.onerror=e=>{recorderFailure=e.error||Error('Video recording failed.');resolve();};});
    exportCancel=()=>{cancelled=true;if(recorder.state!=='inactive')recorder.stop();};
    visibilityHandler=()=>{if(document.hidden){exportCancel();say('Export paused by leaving the tab. Keep this tab visible and try again.');}};document.addEventListener('visibilitychange',visibilityHandler);
    recorder.start(250);const start=performance.now();
    timer=setInterval(()=>{const elapsed=(performance.now()-start)/1000;draw(Math.min(elapsed,seconds-.01));$('progress').value=Math.min(100,elapsed/seconds*100);$('export-status').textContent=`Creating your film… ${Math.min(100,Math.round(elapsed/seconds*100))}% · keep this tab visible`;if(elapsed>=seconds&&recorder.state!=='inactive')recorder.stop();},1000/30);
    await done;clearInterval(timer);if(recorderFailure)throw recorderFailure;if(cancelled)return;
    const blob=new Blob(chunks,{type:recorder.mimeType||supportedMime});if(blob.size<1000)throw Error('Your browser did not produce a video. Try Chrome or Edge.');
    videoURL=URL.createObjectURL(blob);const link=$('download-again');link.href=videoURL;link.download=`${safeName()}-still-here.${blob.type.includes('mp4')?'mp4':'webm'}`;link.textContent='Save your film again';link.hidden=false;link.click();say('Your film is ready. Keep it close, or share it with someone who remembers.');
  }catch(error){say(error.message||'The film could not export. Try a shorter film or save an image.');}
  finally{clearInterval(timer);if(visibilityHandler)document.removeEventListener('visibilitychange',visibilityHandler);stream?.getTracks().forEach(t=>t.stop());if(audio)await audio.close().catch(()=>{});exportCancel=null;state.exporting=false;state.time=0;lockEditor(false);$('export-progress').hidden=true;update();}
}
$('export').onclick=exportFilm;$('cancel-export').onclick=()=>{exportCancel?.();say('Export canceled. Your photos and edits are still here.');};
window.addEventListener('beforeunload',e=>{if(state.photos.length){e.preventDefault();e.returnValue='';}});
dimensions();update();
