const $=s=>document.querySelector(s),API='https://generativelanguage.googleapis.com/v1beta/';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
let groups=[],limits={},ready=false,E=null;
try{groups=JSON.parse(localStorage.getItem('groups')||'[]')}catch{}
const store=()=>{try{localStorage.setItem('groups',JSON.stringify(groups))}catch{alert('مساحة التخزين ممتلئة، احذف بعض المجموعات')}};
const st=(id,m,t)=>{const e=$(id);e.textContent=m;e.className='st '+(t||'')};
const view=id=>{document.querySelectorAll('.view').forEach(v=>v.classList.toggle('hidden',v.id!==id));scrollTo(0,0)};
const em=e=>e instanceof TypeError?'تعذر الاتصال بالإنترنت أو بخادم Gemini':e.message;
const errMsg=(s,j)=>{const m=j.error?.message||'';
  if(/API key/i.test(m)||s===401)return'مفتاح API غير صحيح';
  if(s===403)return'المفتاح غير مصرح له باستخدام هذا الموديل';
  if(s===404)return'هذا الموديل غير متاح لمفتاحك';
  if(s===429)return'الموديل غير متاح في الخطة المجانية أو تجاوزت الحد المسموح. جرّب موديلاً آخر أو انتظر قليلاً';
  return m||'خطأ غير معروف ('+s+')'};

/* ---------- Gemini ---------- */
async function call(m,body){
  const r=await fetch(`${API}models/${m}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':$('#key').value.trim()},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(errMsg(r.status,j));
  return(j.candidates?.[0]?.content?.parts||[]).map(p=>p.text||'').join('')}

async function verify(){
  const k=$('#key').value.trim();
  if(!k)return st('#s1','أدخل مفتاح API أولاً','err');
  ready=false;st('#s1','جاري التحقق من المفتاح…','load');
  try{
    const r=await fetch(API+'models?pageSize=200',{headers:{'x-goog-api-key':k}}),j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(errMsg(r.status,j));
    const l=(j.models||[]).filter(m=>(m.supportedGenerationMethods||[]).includes('generateContent')&&/gemini/.test(m.name)&&!/embed|tts|image|live|robotics|computer|audio/.test(m.name))
      .sort((a,b)=>/flash/.test(b.name)-/flash/.test(a.name));
    if(!l.length)throw new Error('لا توجد موديلات متاحة لهذا المفتاح');
    l.forEach(m=>limits[m.name.slice(7)]=m.outputTokenLimit);
    $('#model').innerHTML=l.map(m=>`<option value="${m.name.slice(7)}">${esc(m.displayName||m.name)} (${m.name.slice(7)})</option>`).join('');
    if(l.some(m=>m.name==='models/gemini-2.5-flash'))$('#model').value='gemini-2.5-flash';
    $('#model').disabled=false;
    try{localStorage.setItem('gkey',k)}catch{}
    await testModel();
  }catch(e){st('#s1','❌ '+em(e),'err')}}

async function testModel(){
  const m=$('#model').value;ready=false;st('#s1',`جاري اختبار الموديل ${m}…`,'load');
  try{await call(m,{contents:[{parts:[{text:'قل مرحبا'}]}],generationConfig:{maxOutputTokens:20}});
    ready=true;st('#s1',`✅ المفتاح سليم والموديل ${m} يعمل`,'ok')}
  catch(e){st('#s1','❌ '+em(e),'err')}}

const PROMPT=`الملف المرفق يحتوي على عدة أوراق عمل محلولة. افصل كل ورقة عمل على حدة (اعتمد على عناوينها في الملف).
حوّل كل سؤال أو معلومة في كل ورقة إلى سؤال اختيار من متعدد بأربعة اختيارات، بحيث تكون الإجابة الصحيحة هي نفسها الإجابة المذكورة في الملف تماماً، ولا تضف أي معلومة من خارج الملف.
اجعل الاختيارات الخاطئة معقولة ومشابهة. لا تتجاوز أي سؤال في الملف. اكتب بنفس لغة الملف.
أعد JSON فقط بهذا الشكل:
{"worksheets":[{"title":"عنوان الورقة","questions":[{"q":"نص السؤال","options":["أ","ب","ج","د"],"answer":0,"level":"سهل أو متوسط أو صعب"}]}]}
حيث answer هو رقم الاختيار الصحيح (من 0 إلى 3).`;

async function generate(){
  const f=$('#file').files[0],btn=$('#gen');
  if(!f)return st('#s2','اختر ملف PDF أولاً','err');
  if(!ready)return st('#s2','تحقق من المفتاح والموديل أولاً','err');
  btn.disabled=true;st('#s2','جاري قراءة الملف وتوليد الاختبارات… قد يستغرق بضع دقائق ⏳','load');
  try{
    const b64=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=no;r.readAsDataURL(f)});
    const m=$('#model').value;
    const txt=await call(m,{contents:[{parts:[{inline_data:{mime_type:'application/pdf',data:b64}},{text:PROMPT}]}],
      generationConfig:{responseMimeType:'application/json',temperature:.2,maxOutputTokens:Math.min(limits[m]||8192,65536)}});
    let d;try{d=JSON.parse(txt.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g,''))}catch{throw new Error('الرد لم يكتمل لأن الملف كبير. جرّب ملفاً أصغر أو موديلاً آخر')}
    const ws=(d.worksheets||[]).map((w,i)=>({id:i+1,title:w.title||'ورقة '+(i+1),attempts:0,best:null,
      questions:(w.questions||[]).filter(q=>q.q&&Array.isArray(q.options)&&q.options.length>1&&q.options[q.answer]!=null)})).filter(w=>w.questions.length);
    if(!ws.length)throw new Error('لم أجد أسئلة في الملف');
    groups.unshift({id:Date.now(),name:$('#gname').value.trim()||f.name.replace(/\.pdf$/i,''),worksheets:ws});
    store();renderGroups();st('#s2',`✅ تم إنشاء ${ws.length} ورقة عمل`,'ok');
  }catch(e){st('#s2','❌ '+em(e),'err')}
  btn.disabled=false}

/* ---------- المجموعات ---------- */
function openHome(){if(E)clearInterval(E.timer);renderGroups();view('home')}
function renderGroups(){
  $('#groups').innerHTML=groups.length?groups.map(g=>`<article class="card hov" onclick="openG(${g.id})"><h3>📚 ${esc(g.name)}</h3><p class="muted">${g.worksheets.length} ورقة عمل — ${g.worksheets.reduce((a,w)=>a+w.questions.length,0)} سؤال</p></article>`).join('')
    :'<p class="muted">لا توجد مجموعات بعد. ارفع أول ملف PDF.</p>'}
function openG(id){
  const g=groups.find(x=>x.id==id);if(!g)return;
  $('#group').innerHTML=`<div class="ebar"><button class="btn ghost light" onclick="openHome()">رجوع</button><b>${esc(g.name)}</b><button class="btn ghost light" onclick="delG(${g.id})">حذف المجموعة</button></div>
  <div class="cards">${g.worksheets.map(w=>`<article class="card"><h3>📝 ${esc(w.title)}</h3><p class="muted">${w.questions.length} سؤال</p><p><span class="tag">المحاولات: ${w.attempts}</span><span class="tag">أفضل نتيجة: ${w.best==null?'—':w.best+'/'+w.questions.length}</span></p><br><button class="btn" onclick="startEx(${g.id},${w.id})">ابدأ الاختبار</button></article>`).join('')}</div>`;
  view('group')}
function delG(id){if(confirm('تحذف هذه المجموعة نهائياً؟')){groups=groups.filter(g=>g.id!=id);store();openHome()}}

/* ---------- الاختبار ---------- */
function startEx(gid,wid){
  const g=groups.find(x=>x.id==gid),w=g.worksheets.find(x=>x.id==wid);
  const qs=w.questions.map(q=>({q:q.q,lv:q.level||'',o:q.options.map((t,i)=>({t,c:i==q.answer})).sort(()=>Math.random()-.5),pick:null,mk:false}));
  if(E)clearInterval(E.timer);
  E={g,w,qs,i:0,t:qs.length*60,fs:22};
  E.timer=setInterval(tick,1000);
  $('#eTitle').textContent=g.name+' ـ '+w.title;$('#eTotal').textContent='مجموع الأسئلة: '+qs.length;$('#timer').textContent=fmt(E.t);
  view('exam');draw()}
function tick(){E.t--;$('#timer').textContent=fmt(Math.max(E.t,0));if(E.t<=0)finish(true)}
function draw(){
  const q=E.qs[E.i],n=E.qs.length,d=q.pick!==null,last=E.i==n-1,w=E.w;
  $('#qpane').innerHTML=`<div class="qtop"><div><span class="badge">السؤال ${E.i+1}</span>${q.lv?`<span class="tag">${esc(q.lv)}</span>`:''}</div><div class="fs"><button onclick="fs(2)">A+</button><button onclick="fs(0)">A</button><button onclick="fs(-2)">A-</button></div></div>
  <h2 class="qtext" style="font-size:${E.fs}px">${esc(q.q)}</h2>
  <div class="opts ${d?'done':''}">${q.o.map((x,k)=>`<button class="opt ${d?(x.c?'ok':k==q.pick?'bad':'dim'):''}" onclick="pick(${k})"><span class="radio"></span>${esc(x.t)}</button>`).join('')}</div>
  ${d?`<p class="fb ${q.o[q.pick].c?'ok':'bad'}">${q.o[q.pick].c?'✔ إجابة صحيحة':'✘ إجابة خاطئة — الإجابة الصحيحة باللون الأخضر'}</p>`:''}
  <div class="qfoot"><div class="acts"><button class="btn" onclick="${last?'finish()':'go(E.i+1)'}">${last?'إنهاء الاختبار':'حفظ والتالي'}</button><button class="btn ghost" onclick="go(E.i-1)" ${E.i?'':'disabled'}>السؤال السابق</button></div><button class="btn ghost" onclick="mk()">${q.mk?'☑':'☐'} أضف السؤال للمراجعة</button></div>`;
  const an=E.qs.filter(x=>x.pick!==null).length,ok=E.qs.filter(x=>x.pick!==null&&x.o[x.pick].c).length;
  $('#nav').innerHTML=`<div class="box center"><div class="avatar">👤</div><small>المحاولات السابقة: ${w.attempts}</small><small>أفضل نتيجة: ${w.best==null?'—':w.best+'/'+n}</small><hr><b>تمت الإجابة: ${an} / ${n}</b><div><span class="chip ok">صحيح ${ok}</span><span class="chip bad">خطأ ${an-ok}</span></div></div>
  <div class="box qgrid">${E.qs.map((x,k)=>`<button class="qn ${k==E.i?'cur ':''}${x.pick!==null?(x.o[x.pick].c?'ok ':'bad '):''}${x.mk?'mk':''}" onclick="go(${k})">${k+1}</button>`).join('')}</div>
  <button class="btn" style="width:100%" onclick="finish()">إنهاء الاختبار</button>`}
function go(i){if(i>=0&&i<E.qs.length){E.i=i;draw()}}
function pick(k){const q=E.qs[E.i];if(q.pick===null){q.pick=k;draw()}}
function mk(){const q=E.qs[E.i];q.mk=!q.mk;draw()}
function fs(d){E.fs=d?Math.min(40,Math.max(14,E.fs+d)):22;draw()}
function leave(){if(confirm('تخرج من الاختبار؟ لن تُحسب هذه المحاولة.')){clearInterval(E.timer);openG(E.g.id)}}
function finish(force){
  const un=E.qs.filter(q=>q.pick===null).length;
  if(!force&&un&&!confirm(`باقي ${un} سؤال بدون إجابة. تنهي الاختبار؟`))return;
  clearInterval(E.timer);
  const n=E.qs.length,w=E.w,sc=E.qs.filter(q=>q.pick!==null&&q.o[q.pick].c).length;
  w.attempts++;if(w.best==null||sc>w.best)w.best=sc;store();
  $('#modal').innerHTML=`<div class="card pop"><h2>انتهى الاختبار 🎉</h2><div class="score">${sc}/${n}</div><p>${Math.round(sc/n*100)}%</p><p class="muted">عدد المحاولات: ${w.attempts}</p><p class="muted">أفضل نتيجة: ${w.best}/${n}</p>
  <div class="acts"><button class="btn" onclick="retry()">أعد الاختبار</button><button class="btn ghost" onclick="closeM();openG(${E.g.id})">رجوع</button></div></div>`;
  $('#modal').classList.remove('hidden')}
function closeM(){$('#modal').classList.add('hidden')}
function retry(){closeM();startEx(E.g.id,E.w.id)}

/* ---------- تشغيل ---------- */
$('#verify').onclick=verify;$('#model').onchange=testModel;$('#gen').onclick=generate;
try{const k=localStorage.getItem('gkey');if(k){$('#key').value=k;verify()}}catch{}
renderGroups();
