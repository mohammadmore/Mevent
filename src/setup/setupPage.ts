import fs from 'fs';
import path from 'path';

/** The site's own font, inlined: the page cannot know yet under which address its files are. */
function fontFace(): string {
  try {
    const dir = path.join(process.cwd(), 'dist', 'assets');
    const file = fs.readdirSync(dir).find(f => /^Vazirmatn-Variable-.*\.woff2$/.test(f));
    return file ? `@font-face{font-family:Vazirmatn;font-weight:100 900;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(dir, file)).toString('base64')}) format("woff2")}` : '';
  } catch { return ''; }
}

const field = (id: string, label: string, hint = '', attrs = '') => `
<label for="${id}">${label}</label>
<input id="${id}" name="${id}" autocomplete="off" ${attrs}>
<p class="err" id="${id}-err" role="alert"></p>${hint ? `<p class="hint">${hint}</p>` : ''}`;
const LTR = 'dir="ltr" autocapitalize="none" spellcheck="false"';

export const setupPage = () => `<!doctype html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>نصب می‌ونت</title>
<style>${fontFace()}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;font:16px/1.8 Vazirmatn,Tahoma,sans-serif;color:#1e1b2e;background:linear-gradient(160deg,#FDF2FA,#F5F3FF 50%,#EEF4FF) fixed;padding:32px 16px}
main{max-width:620px;margin:auto}
h1{font-size:28px;margin:0 0 4px}h2{font-size:19px;margin:0 0 4px}
.lead{margin:0 0 24px;color:#4b4a5c}
section{background:rgb(255 255 255/.72);border:1px solid #fff;box-shadow:0 0 0 1px rgb(91 33 182/.07),0 6px 20px -6px rgb(91 33 182/.16);border-radius:18px;padding:20px;margin-bottom:16px}
label{display:block;font-weight:600;font-size:15px;margin-top:14px}
input,select{width:100%;height:46px;font:inherit;padding:0 12px;border:1px solid rgb(76 29 149/.3);border-radius:12px;background:#fff;color:inherit;margin-top:4px}
input[dir=ltr]{text-align:left}
input:focus,select:focus,button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid #8b5cf6;outline-offset:1px}
input.bad{border-color:#b91c1c}
.hint{margin:4px 0 0;font-size:14px;color:#565b68}.err{margin:4px 0 0;font-size:14px;color:#b91c1c;font-weight:600}.err:empty{display:none}
summary{cursor:pointer;font-weight:600;min-height:44px;display:list-item;padding-top:8px}
button,.go{display:block;width:100%;min-height:52px;border:0;border-radius:14px;color:#fff;font:700 17px/52px Vazirmatn,Tahoma,sans-serif;text-align:center;text-decoration:none;cursor:pointer;background:linear-gradient(120deg,#3B4FD8,#6A2BC9 35%,#9420B0 70%,#B01C82)}
button:disabled{opacity:.6;cursor:wait}
code{direction:ltr;unicode-bidi:isolate;background:rgb(91 33 182/.08);border-radius:6px;padding:1px 6px}
.code{display:block;font-size:20px;text-align:center;padding:12px;margin:12px 0;user-select:all}
[hidden]{display:none!important}
</style></head><body><main>
<form id="f" novalidate>
<h1>نصب می‌ونت</h1><p class="lead">این فرم را یک بار پر کنید. جدول‌ها، تنظیمات و حساب مدیر خودکار ساخته می‌شوند.</p>
<section><h2>۱. کد نصب</h2>${field('code', 'کد داخل فایل setup-code.txt', 'این فایل در پوشه‌ی برنامه، در File Manager سی‌پنل است. باز کردنش ثابت می‌کند هاست مال شماست.', LTR)}</section>
<section><h2>۲. آدرس سایت</h2>${field('url', 'آدرسی که کاربران باز می‌کنند', 'خودکار پر شده است. باید با https شروع شود.', LTR + ' inputmode="url"')}</section>
<section><h2>۳. پایگاه داده (PostgreSQL)</h2>
${field('dbName', 'نام پایگاه داده', 'کامل و با پیشوند، مثل <code>myhost_mevent</code>', LTR)}
${field('dbUser', 'نام کاربر پایگاه داده', 'مثل <code>myhost_mevent</code>', LTR)}
${field('dbPassword', 'رمز کاربر پایگاه داده', '', LTR)}
<details id="more"><summary>آدرس و پورت (معمولاً نیازی به تغییر نیست)</summary>
${field('dbHost', 'آدرس سرور', '', LTR + ' value="localhost"')}${field('dbPort', 'پورت', '', LTR + ' value="5432" inputmode="numeric"')}</details></section>
<section><h2>۴. حساب مدیر سایت</h2>
${field('adminName', 'نام شما')}
${field('adminUser', 'نام کاربری (انگلیسی)', 'با این نام وارد سایت می‌شوید.', LTR)}
${field('adminPassword', 'رمز عبور (دست‌کم ۸ نویسه)', 'جایی امن یادداشتش کنید.', LTR)}</section>
<section><h2>۵. پیامک و درگاه (اختیاری)</h2><p class="hint">اگر هنوز ندارید خالی بگذارید. بعداً در فایل <code>settings.env</code> اضافه می‌کنید.</p>
<label for="sms">سرویس پیامک</label><select id="sms" name="sms"><option value="">فعلاً بدون پیامک</option><option value="kavenegar">کاوه‌نگار</option><option value="smsir">sms.ir</option></select>
<div id="smsBox" hidden>${field('smsKey', 'کلید API', '', LTR)}${field('smsTemplate', 'الگوی کد ورود', 'کاوه‌نگار: نام الگو. sms.ir: شماره‌ی الگو.', LTR)}</div>
${field('merchant', 'کد پذیرنده‌ی زرین‌پال', '', LTR)}</section>
<p class="err" id="all-err" role="alert"></p>
<button id="go">نصب سایت</button>
</form>
<section id="done" hidden tabindex="-1"><h1>سایت نصب شد</h1>
<p>با نام کاربری <code id="who"></code> و رمزی که نوشتید وارد شوید.</p>
<div id="rec"><p><b>این کد بازیابی را همین حالا یادداشت کنید.</b> اگر رمز را فراموش کنید فقط با آن وارد می‌شوید و دیگر نشان داده نمی‌شود:</p><code class="code" id="recovery"></code></div>
<p id="old" hidden>این نام کاربری از قبل در پایگاه داده بود و تغییری نکرد؛ با رمز قبلی خودش وارد شوید.</p>
<a class="go" id="open">باز کردن سایت</a></section>
</main><script>
const $=i=>document.getElementById(i),f=$('f');
$('url').value=location.origin+location.pathname.replace(/\\/+$/,'');
$('sms').onchange=()=>{$('smsBox').hidden=!$('sms').value};
f.onsubmit=async e=>{e.preventDefault();
document.querySelectorAll('.err').forEach(x=>x.textContent='');document.querySelectorAll('.bad').forEach(x=>x.classList.remove('bad'));
$('go').disabled=true;$('go').textContent='در حال نصب… صفحه را نبندید';
let r;try{const p=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(f)))});r=await p.json()}
catch{r={error:'پاسخی از سرور نیامد. اتصال اینترنت را ببینید و دوباره امتحان کنید.'}}
$('go').disabled=false;$('go').textContent='نصب سایت';
if(r.url){f.hidden=true;$('done').hidden=false;$('who').textContent=r.username;$('recovery').textContent=r.recoveryCode||'';$('rec').hidden=!r.recoveryCode;$('old').hidden=!!r.recoveryCode;$('open').href=r.url;$('done').focus();return}
const el=r.field&&$(r.field);($(r.field+'-err')||$('all-err')).textContent=r.error||'نصب انجام نشد.';
if(el){if(el.closest('details'))$('more').open=true;el.classList.add('bad');el.focus()}};
</script></body></html>`;
