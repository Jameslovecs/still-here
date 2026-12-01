import {chromium} from 'playwright';
import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const name=(await readdir('test-results')).find(n=>n.endsWith('.mp4')||n.endsWith('.webm'));
const bytes=await readFile('test-results/'+name);
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage();await page.goto('http://localhost:5173');
const info=await page.evaluate(async ({base64,type})=>{
 const video=document.createElement('video');video.muted=true;video.src=`data:${type};base64,${base64}`;document.body.replaceChildren(video);
 await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=reject;});
 await video.play();await new Promise(r=>setTimeout(r,1200));video.pause();
 return {duration:video.duration,width:video.videoWidth,height:video.videoHeight,audioBytes:video.webkitAudioDecodedByteCount,videoBytes:video.webkitVideoDecodedByteCount};
},{base64:bytes.toString('base64'),type:name.endsWith('.mp4')?'video/mp4':'video/webm'});
console.log(info);assert(info.duration>7&&info.duration<10);assert.equal(info.width,800);assert.equal(info.height,800);assert(info.videoBytes>0);assert(info.audioBytes>0);
await page.screenshot({path:'test-results/video-playback.png'});await browser.close();console.log('PASS: exported video decodes, has expected duration and dimensions, and includes decodable audio.');
