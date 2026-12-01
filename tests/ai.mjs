import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage();
page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text().slice(0,300));});
page.on('pageerror',e=>console.log('ERROR',e.message));
const requests=[];page.on('request',r=>{requests.push({method:r.method(),url:r.url(),body:r.postData()||''});});
await page.goto(process.env.TEST_URL||'http://localhost:5173');
await page.locator('#photos').setInputFiles('dist/assets/dog.jpg');await page.waitForFunction(()=>document.querySelectorAll('.photo-item').length===1);
await page.locator('#ai-button').click();
let last='';
for(let i=0;i<120;i++) {await page.waitForTimeout(2000);const text=await page.locator('#ai-status').innerText();if(text!==last){console.log(text);last=text;}if(text.includes('is ready')||text.includes('could not')||text.includes('unavailable')||text.includes('too long'))break;}
const status=await page.locator('#ai-status').innerText();
const appWrites=requests.filter(r=>r.method!=='GET' && !(new URL(r.url).origin===new URL(process.env.TEST_URL||'http://localhost:5173').origin && new URL(r.url).pathname.startsWith('/cdn-cgi/challenge-platform/')));
console.log('APP_WRITE_REQUESTS',appWrites.map(r=>({method:r.method(),url:r.url.slice(0,160)})));
assert(!requests.some(r=>r.body.includes('data:image/') || r.body.includes('/9j/4AAQSkZJRg')), 'No image data may be posted, including to infrastructure endpoints');
await page.screenshot({path:'test-results/ai.png',fullPage:true});
await browser.close();
assert.match(status,/Depth motion is ready/);assert.equal(appWrites.length,0);console.log('PASS: actual model inference completed; no photo upload requests.');
