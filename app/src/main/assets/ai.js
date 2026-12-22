// Programme Studio: optional real AI provider + free, local, rule-based smart planner.
// No API key is stored in browser state or sent in exports.
"use strict";
const AI_DEFAULTS={title:"Kettlebell programme",prompt:"",weeks:1,days:1,minutes:30,level:"I",kit:"S",style:"full",complex:"mixed",format:"circuit",stations:6,work:40,rest:20,warm:4,cool:3,exclude:"",include:""};
const AI_FOCUS=[["full","Full body"],["strength","Strength"],["conditioning","Conditioning"],["legs","Lower body"],["upper","Upper body"],["core","Core & stability"],["mobility","Mobility & control"]];
const AI_FORMAT=[["circuit","Timed circuit"],["emom","EMOM (one-minute station)"],["complex","Complex / flow intervals"],["strength","Controlled strength sets"]];
const AI_CONTENT=[["mixed","Mix singles, combos & complexes"],["none","Single exercises only"],["only","Combos & complexes only"]];
let aiDraft=null,aiBusy=null,aiError="",aiResult=null,aiRevision="",aiRequestSerial=0,aiManualPrompt="";
const aiClamp=(x,min,max,def)=>Number.isFinite(Number(x))?Math.round(Math.min(max,Math.max(min,Number(x)))):def;
function aiPrefs(raw={}) {
 const d={...AI_DEFAULTS,...raw};
 const take=(key,min,max)=>d[key]=aiClamp(d[key],min,max,AI_DEFAULTS[key]);
 take("weeks",1,6);take("days",1,3);if(d.weeks*d.days>12)d.weeks=Math.max(1,Math.floor(12/d.days));
 take("minutes",10,90);take("stations",3,10);take("work",15,120);take("rest",10,120);take("warm",0,15);take("cool",0,15);
 for(let [k,v] of Object.entries({level:["B","I","A"],kit:["S","D","any"],style:AI_FOCUS.map(x=>x[0]),complex:AI_CONTENT.map(x=>x[0]),format:AI_FORMAT.map(x=>x[0])}))if(!v.includes(d[k]))d[k]=AI_DEFAULTS[k];
 for(let k of ["title","prompt","include","exclude"])d[k]=String(d[k]||"").slice(0,k==="prompt"?1600:180);
 if(d.format==="emom"){d.work=Math.min(d.work,50);d.rest=60-d.work}
 return d;
}
function aiGetPrefs(){return aiDraft||(aiDraft=aiPrefs(state.aiPrefs||{}))}
function aiConfig(){try{return window.AndroidBridge?JSON.parse(AndroidBridge.aiConfig()):{provider:"gemini",model:"gemini-flash-latest",hasKey:false}}catch{return{provider:"gemini",model:"gemini-flash-latest",hasKey:false}}}
const aiMoveText=e=>[e.name,e.family,e.area,...(e.steps||[]).map(s=>s.name)].join(" ").toLowerCase();
function aiExclusion(c){
 const clauses=[...String(c.prompt).matchAll(/\b(?:no|avoid|without|exclude)\s+([a-z][a-z /-]{1,80}?)(?=\s+(?:but|with|include|focus|prefer|use)\b|[,.!;\n]|$)/gi)].flatMap(x=>x[1].split(/\s+(?:or|and)\s+|\//i));
 const words=[...String(c.exclude).split(/[,;\n]+/),...clauses].map(x=>x.trim().toLowerCase()).filter(Boolean);
 return e=>words.some(w=>{
  let term=w.replace(/\b(exercises?|movements?|work|moves|training)\b/g,"").trim();
  if(!term)return false;
  if(term.includes("overhead"))return /overhead|press|snatch|jerk|thruster|halo/i.test(aiMoveText(e));
  if(term.includes("floor"))return /floor|plank|push-up|kneel|getup|get-up|sit-up|bridge/i.test(aiMoveText(e));
  if(term==="presses")term="press";
  if(term==="lunges")term="lunge";
  return aiMoveText(e).includes(term)||aiMoveText(e).includes(term.replace(/s$/,""))
 });
}
function aiPool(c){
 const avoid=/american swing|catch|rotational|single-leg swing|bottoms-up|overhead squat|sots press|jefferson|deficit|bulgarian|heel-elevated|wall goblet|devil press|man maker|bear complex|high pull|pistol|split jerk|renegade|upright row|step-up|chest-supported|snatch|jerk|single-leg|curtsy|crush press|good morning|hip thrust/i;
 const excludes=aiExclusion(c),movementText=aiMoveText;
 let pool=all().filter(e=>!e.noLoad&&eligible(e,c)&&e.type!=="Original sequence"&&!avoid.test(e.name)&&!excludes(e)&&(!e.steps||e.steps.every(s=>{let x=get(s.id);return x&&(x.noLoad||eligible(x,{...c,complex:"mixed"}))&&!avoid.test(x.name)&&!excludes(x)})));
 if(c.complex==="none")pool=pool.filter(e=>!e.steps);if(c.complex==="only"||c.format==="complex")pool=pool.filter(e=>e.steps);
 // Keep selection focused, while preserving valid full-body combos.
 const strict=e=>{
  if(c.style==="legs")return ["Legs","Lower body","Full body"].includes(e.area)&& (e.steps?/squat|lunge|deadlift|hinge/i.test(movementText(e)):["hinge","squat","lunge","carry","swing"].includes(e.family));
  if(c.style==="upper")return ["Back","Shoulders","Chest","Arms","Full body"].includes(e.area)&&(e.steps?/row|press|clean/i.test(movementText(e)):["row","press","floorpress","carry","clean"].includes(e.family));
  if(c.style==="core")return ["core","carry","row","squat","hinge"].includes(e.family)||/core|carry|rack/i.test(movementText(e));
  if(c.style==="mobility")return ["mobility","carry","hinge","squat","lunge"].includes(e.family)||e.type==="Flow";
  if(c.style==="strength")return e.steps?e.type!=="Flow"&&e.area!=="Conditioning":["hinge","squat","lunge","row","press","floorpress","carry","clean"].includes(e.family);
  if(c.style==="conditioning")return e.steps||["swing","hinge","squat","lunge","carry","row"].includes(e.family);
  return !["getup","windmill"].includes(e.family)
 };
 return pool.filter(strict);
}
function aiResolvePrompt(c){
 let d={...c},s=c.prompt.toLowerCase();
 // Explicit UI settings are authoritative, except when the offline planner recognises an unambiguous instruction.
 let m=s.match(/\b(\d{1,2})\s*(?:minute|minutes|min)\b/);if(m)d.minutes=aiClamp(m[1],10,90,d.minutes);
 m=s.match(/\b(\d)\s*weeks?\b/);if(m)d.weeks=aiClamp(m[1],1,6,d.weeks);
 m=s.match(/\b(\d)\s*(?:sessions?|classes?|days?)\s*(?:a|per|each)\s*week/);if(m)d.days=aiClamp(m[1],1,3,d.days);
 if(/\bbeginner|foundation|new to kettlebell/.test(s))d.level="B";else if(/\badvanced\b/.test(s))d.level="A";else if(/\bintermediate\b/.test(s))d.level="I";
 if(/\bdouble (?:bell|kettlebell)|two kettlebells/.test(s))d.kit="D";else if(/\bsingle (?:bell|kettlebell)|one kettlebell/.test(s))d.kit="S";
 if(/\blower body|leg day|leg focus/.test(s))d.style="legs";else if(/\bupper body/.test(s))d.style="upper";else if(/\bcore\b/.test(s))d.style="core";else if(/\bconditioning|cardio/.test(s))d.style="conditioning";else if(/\bstrength\b/.test(s))d.style="strength";else if(/\bmobility\b/.test(s))d.style="mobility";else if(/\bfull body\b/.test(s))d.style="full";
 if(/\bcomplexes only|combos only|only combinations|only complexes|only combos/.test(s))d.complex="only";else if(/\bno complexes|single exercises only/.test(s))d.complex="none";
 if(/\bemom\b/.test(s))d.format="emom";
 m=s.match(/\b(\d{1,3})\s*(?:sec(?:onds?)?)?\s*(?:work|on)\b/);if(m)d.work=aiClamp(m[1],15,120,d.work);
 m=s.match(/\b(\d{1,3})\s*(?:sec(?:onds?)?)?\s*(?:rest|off|recovery)\b/);if(m)d.rest=aiClamp(m[1],10,120,d.rest);
 return aiPrefs(d)
}
function aiAllowed(c){if(c.warm+c.cool>=c.minutes-1)throw Error("Allow more main-session time: shorten the warm-up or cool-down.");if(c.complex==="none"&&c.format==="complex")throw Error("Complex format conflicts with single-exercise-only content.");const p=aiPool(c);if(p.length<1)throw Error("No exercises match those filters. Try widening the equipment, level or exclusions.");const n=Math.min(c.stations,p.length);if(n*c.work+Math.max(0,n-1)*c.rest>(c.minutes-c.warm-c.cool)*60)throw Error("One round of "+n+" stations will not fit the main session. Shorten work or recovery, reduce stations, or extend the class.");return p}
function aiCompileSession(c,session,week,day,index,pool,source){
 const allowed=new Map(pool.map(e=>[e.id,e])), seen=new Set(), steps=[];
 if(!session||!Array.isArray(session.stations))throw Error("The response has no station list.");
 for(let item of session.stations.slice(0,10)){
  if(!item||typeof item.id!=="string"||!allowed.has(item.id)||seen.has(item.id))continue;
  seen.add(item.id);steps.push({e:allowed.get(item.id),notes:String(item.notes||"").slice(0,220)});
 }
 if(!steps.length)throw Error("The model did not return valid catalogue movements for session "+(index+1)+".");
 let n=Math.min(c.stations,pool.length);if(steps.length<n)throw Error("Session "+(index+1)+" returned "+steps.length+" valid stations; "+n+" were requested. Regenerate or adjust filters.");
 if(c.complex==="mixed"&&pool.some(e=>e.steps)&&!steps.some(s=>s.e.steps))throw Error("Session "+(index+1)+" omitted combos/complexes. Try regenerate.");
 const selected=steps.slice(0,n);const rows=[];
 function phase(p,seconds,ids){if(seconds<=0)return;ids=ids.filter(id=>!aiExclusion(c)(get(id)));if(!ids.length){ids=NOLOAD.filter(e=>!aiExclusion(c)(e)).map(e=>e.id)}if(!ids.length)throw Error("The exclusions remove every warm-up or cool-down movement. Adjust or set that phase to zero.");const count=Math.min(ids.length,Math.ceil(seconds/60));let left=seconds;for(let i=0;i<count;i++){let n=Math.ceil(left/(count-i));rows.push(row(ids[i],n,p));left-=n}}
 phase("warm",c.warm*60,["warm-3","warm-1","warm-0","warm-2"]);
 const leftTotal=(c.minutes-c.warm-c.cool)*60;let left=leftTotal,i=0;
 while(left>0&&i<500){
  const step=selected[i%selected.length];
  // Do not create a tiny last work interval; use the remainder as recovery.
  if(left<10){rows.push(row(null,left,"rest"));left=0;break}
  let seconds=Math.min(c.work,left);rows.push(row(step.e.id,seconds,"work",step.notes||"Work with controlled technique; choose an appropriate bell."));left-=seconds;i++;
  if(left>0){let rest=Math.min(c.rest,left);rows.push(row(null,rest,"rest"));left-=rest}
 }
 phase("cool",c.cool*60,["warm-3","warm-4","warm-5","warm-6"]);
 if(duration(rows)!==c.minutes*60)throw Error("Could not allocate exact class time. Try different timings.");
 const suffix=c.weeks*c.days>1?" · W"+week+" / S"+day:"";
 const name=(c.title||"Kettlebell programme").slice(0,85)+suffix;
 const summary=String(session.name||"Session "+(index+1)).slice(0,100);
 return {id:uid(),name,rows,notes:[summary,String(session.notes||"").slice(0,1000),"Structure: "+AI_FORMAT.find(x=>x[0]===c.format)[1]+". Review before teaching and rest or park the bell when needed."].filter(Boolean).join("\n"),week,day,summary,source}
}
function aiOffline(c,pool){
 const used=new Map(), chosen=[], terms=(c.include+" "+c.prompt).toLowerCase().split(/[\s,;]+/).filter(t=>t.length>3);
 const score=e=>terms.reduce((s,t)=>s+(e.name.toLowerCase().includes(t)?2:0),0);
 const n=Math.min(c.stations,pool.length);
 for(let w=1;w<=c.weeks;w++)for(let d=1;d<=c.days;d++){
  let picks=[],families=new Set(),sorted=pool.map(e=>({e,rank:score(e)-(used.get(e.id)||0)*3+Math.random()})).sort((a,b)=>b.rank-a.rank).map(x=>x.e);
  if(c.complex==="mixed"){const seq=sorted.find(e=>e.steps);if(seq){picks.push(seq);families.add(seq.family)}}
  for(const e of sorted){if(picks.length>=n)break;if(!picks.includes(e)&&!families.has(e.family)){picks.push(e);families.add(e.family)}}
  for(const e of sorted){if(picks.length>=n)break;if(!picks.includes(e))picks.push(e)}
  picks.forEach(e=>used.set(e.id,(used.get(e.id)||0)+1));
  const progress=w===1?"Practice the patterns at a comfortable effort.":w===c.weeks?"Consolidate technique and repeat comfortable movements; no need to increase load.":"Repeat familiar movement patterns with controlled technique. Only increase challenge if participants are ready.";
  const obj={name:AI_FOCUS.find(x=>x[0]===c.style)[1]+" · "+AI_FORMAT.find(x=>x[0]===c.format)[1],notes:progress,stations:picks.map(e=>({id:e.id,notes:e.steps?"Work through the linked sequence at a controlled pace; change sides as appropriate.":"Keep quality reps; switch sides evenly if unilateral."}))};
  chosen.push(aiCompileSession(c,obj,w,d,chosen.length,pool,"Offline smart planner"))
 }
 return chosen
}
function aiPrompt(c,pool,revision=""){
 const catalog=pool.map(e=>[e.id,e.name,e.type,e.family,e.steps?.map(s=>s.name).join(" + ")||""].join(" | ")).join("\n");
 const count=Math.min(c.stations,pool.length),total=c.weeks*c.days;
 return "You are assisting an experienced kettlebell group fitness instructor. Create a practical, conservative class/programme plan from the supplied local movement catalogue. Output JSON only, no Markdown or commentary.\n"+
 "Return exactly "+total+" sessions, in week/day order, each containing exactly "+count+" unique station IDs from the catalogue. Schema: {\"sessions\":[{\"name\":\"short session focus\",\"notes\":\"brief teaching and progression cues\",\"stations\":[{\"id\":\"exact catalogue ID\",\"notes\":\"short practical cue or rep suggestion\"}]}]}.\n"+
 "The app will independently construct the warm-up, cool-down, repeats, recovery and exact duration from the settings. Do not invent exercise IDs, extra exercises, new timings, weights, or unsafe progressions. Keep moves appropriate to level and equipment, balanced across the week, with clear side changes. Prefer controlled transitions and rest when necessary. Do not prescribe rehabilitation or medical advice. A human instructor will review. "+(c.complex==="mixed"&&pool.some(e=>e.steps)?"Include at least one listed combination, complex or flow in every session. ":"")+"\n"+
 "SETTINGS (authoritative): "+JSON.stringify({programme:c.title,weeks:c.weeks,sessionsPerWeek:c.days,minutes:c.minutes,level:c.level,equipment:c.kit,focus:c.style,content:c.complex,format:c.format,workSeconds:c.work,recoverySeconds:c.rest,warmUpMinutes:c.warm,coolDownMinutes:c.cool,stations:count,includePreference:c.include,exclude:c.exclude})+
 "\nINSTRUCTOR REQUEST (use as preferences subject to settings and safety): "+c.prompt+(revision?"\nREVISION REQUEST: "+revision:"")+
 "\nCATALOGUE (ID | name | type | family | sequence components):\n"+catalog;
}
function aiParseResponse(text,c,pool,source){
 let s=String(text||"").trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""),obj=JSON.parse(s);
 if(!obj||!Array.isArray(obj.sessions)||obj.sessions.length!==c.weeks*c.days)throw Error("Wrong number of sessions. Request "+(c.weeks*c.days)+" sessions and try again.");
 return obj.sessions.map((session,i)=>aiCompileSession(c,session,Math.floor(i/c.days)+1,i%c.days+1,i,pool,source))
}
function aiReadForm(){const f=$("#aiForm");if(!f)return aiGetPrefs();let d=Object.fromEntries(new FormData(f));d=aiPrefs(d);aiDraft=d;state.aiPrefs=d;persist();return d}
function aiRenderResults(){
 const dest=$("#aiResults");if(!dest)return;
 if(aiBusy){dest.innerHTML='<div class="ai-status"><span class="ai-spinner"></span><div><b>Generating your programme…</b><p>Waiting for '+esc(aiBusy.provider)+' to return catalogue-based stations.</p><button class="small" data-ai="cancel">Cancel</button></div></div>';return}
 if(aiError){dest.innerHTML='<div class="ai-status ai-error"><b>Could not generate programme</b><p>'+esc(aiError)+'</p><p>Nothing in your current class or saved library was changed.</p></div>';return}
 if(!aiResult){dest.innerHTML='<div class="empty">Your generated sessions will appear here. Review them before saving or teaching.</div>';return}
 const a=aiResult,rows=a.sessions;
 dest.innerHTML='<div class="plan-banner"><div><h2>'+esc(a.config.title)+'</h2><p>'+rows.length+' sessions · '+esc(a.source)+' · '+a.config.weeks+' week'+(a.config.weeks===1?"":"s")+'</p></div><div class="plan-number"><strong>'+fmt(a.config.minutes*60)+'</strong><span>each session</span></div></div><div class="plan-controls"><button class="primary" data-ai="saveAll">Save all sessions</button><button data-ai="open" data-i="0">Open first class</button><button data-ai="regenerate">Regenerate</button></div>'+
 rows.map((p,i)=>'<details class="segment ai-session" '+(i===0?"open":"")+'><summary><span class="dot work"></span> Week '+p.week+' · Session '+p.day+' <span class="time">'+fmt(duration(p.rows))+'</span></summary><div class="ai-session-body"><h3>'+esc(p.summary)+'</h3><p>'+esc(p.notes.split("\n").slice(1,-1).join(" "))+'</p><div class="ai-stations">'+[...new Map(p.rows.filter(r=>r.phase==="work").map(r=>[r.id,r])).values()].map((r,i)=>'<div><span>'+String(i+1).padStart(2,"0")+'</span><div><b>'+esc(rowName(r))+'</b><small>'+esc(r.notes)+'</small></div><span>'+r.sec+'s</span></div>').join("")+'</div><div class="actions"><button class="primary" data-ai="open" data-i="'+i+'">Open & edit</button><button data-ai="save" data-i="'+i+'">Save class</button></div></div></details>').join("")+
 '<label class="field"><span>Change the programme</span><textarea id="aiRevision" placeholder="e.g. Less overhead work, more controlled lower-body complexes">'+esc(aiRevision)+'</textarea></label><button class="block" data-ai="revise">Revise programme</button>';
 $("#aiRevision").oninput=e=>aiRevision=e.target.value.slice(0,600);
}
function renderAI(){
 const c=aiGetPrefs(),cfg=aiConfig(),cloud=cfg.hasKey;
 $("#app").innerHTML=header("AI programme generator","Describe a class or a series of sessions. Review every plan before teaching.",'<button data-action="planner">Class planner</button>')+
 '<div class="layout ai-layout"><aside class="panel"><h2>Programme instructions</h2><form id="aiForm"><label class="field"><span>What would you like to teach?</span><textarea name="prompt" class="ai-prompt" maxlength="1600" placeholder="e.g. 4 weeks, 2 classes a week, 30 minutes. Mixed ability, single bell, plenty of swing and squat combinations, no overhead work.">'+esc(c.prompt)+'</textarea></label><div class="fields" style="margin-top:12px">'+field("Programme name","title","text",c.title,"required fullfield maxlength=100")+
 field("Weeks","weeks","number",c.weeks,"min=1 max=6 required")+field("Sessions per week","days","number",c.days,"min=1 max=3 required")+
 field("Session length (min)","minutes","number",c.minutes,"min=10 max=90 required")+field("Stations","stations","number",c.stations,"min=3 max=10 required")+
 selectField("Level","level",Object.entries(LEVEL),c.level)+selectField("Bell setup","kit",[["S","Single bell"],["D","Double bell"],["any","Single / double"]],c.kit)+
 selectField("Class focus","style",AI_FOCUS,c.style)+selectField("Format","format",AI_FORMAT,c.format)+selectField("Exercise content","complex",AI_CONTENT,c.complex,true)+
 field("Work (sec)","work","number",c.work,"min=15 max=120 required")+field("Recovery (sec)","rest","number",c.rest,"min=10 max=120 required")+
 field("Warm-up (min)","warm","number",c.warm,"min=0 max=15 required")+field("Cool-down (min)","cool","number",c.cool,"min=0 max=15 required")+
 field("Prefer movements","include","text",c.include,"fullfield maxlength=180 placeholder='Swings, rows'")+field("Exclude movements","exclude","text",c.exclude,"fullfield maxlength=180 placeholder='Overhead, floor'")+
 '</div><div class="notice ai-tip">Up to 12 sessions in one programme. EMOM fixes the interval to 60 seconds. Typed instructions are interpreted; confirm the settings shown in the results.</div><button class="primary block" type="button" data-ai="cloud" '+(aiBusy?"disabled":"")+'>✨ Generate with AI</button><button class="block" type="button" data-ai="offline" '+(aiBusy?"disabled":"")+'>Generate offline (no key needed)</button><button class="block" type="button" data-ai="manual" '+(aiBusy?"disabled":"")+'>Use ChatGPT manually (copy & import)</button></form>'+
 '<div class="preset-box"><h3>AI connection</h3><p class="ai-connect">'+(cloud?'● Connected: '+esc(cfg.provider==="openai"?"OpenAI":"Gemini")+' · '+esc(cfg.model):'○ No AI key configured. Offline and ChatGPT import are available.')+'</p><button data-ai="settings">'+(cloud?"Change AI settings":"Connect Gemini / OpenAI")+'</button></div></aside>'+
 '<section class="panel"><h2>Programme preview</h2><div id="aiResults"></div><div class="notice" style="margin-top:12px">All generated station IDs are checked against your exercise collection, level, equipment and exclusions. Review movement choices, coaching cues and timing before saving.</div></section></div>';
 $("#aiForm").oninput=()=>{aiReadForm()};$("#aiForm").onsubmit=e=>e.preventDefault();aiRenderResults()
}
function aiSaveConfig(){const f=$("#aiConfigForm");if(!f)return;const d=Object.fromEntries(new FormData(f));try{if(!window.AndroidBridge)throw Error("AI connections are available in the Android app.");const a=JSON.parse(AndroidBridge.saveAiConfig(d.provider,d.model,d.key||""));f.elements.key.value="";if(!a.ok)throw Error(a.error||"Could not save AI settings.");$("#dialog").close();render();toast("AI settings saved");}catch(e){toast(e.message)}}
function aiShowSettings(){
 const c=aiConfig();modal("Connect an AI provider",'<form id="aiConfigForm"><div class="fields">'+selectField("Provider","provider",[["gemini","Google Gemini"],["openai","OpenAI"]],c.provider,true)+field("Model ID","model","text",c.model,"required fullfield maxlength=100")+field(c.hasKey?"API key (leave blank to keep it)":"API key","key","password","","fullfield autocomplete=off maxlength=500")+'</div><p class="notice">Use your own provider API key. It is encrypted by Android, excluded from exports, and never uploaded to GitHub. Cloud requests send your programme instructions, settings and eligible exercise list to that provider; API fees or quotas may apply. No key is needed for the offline planner.</p><div class="actions"><button class="primary" type="submit">Save connection</button><button type="button" data-ai="keyPage">Get API key ↗</button><button type="button" class="danger" data-ai="removeKey">Remove saved key</button></div></form>');
 const f=$("#aiConfigForm");f.elements.provider.onchange=e=>{f.elements.model.value=e.target.value==="openai"?"gpt-6-luna":"gemini-flash-latest";f.elements.key.value=""};f.onsubmit=e=>{e.preventDefault();aiSaveConfig()}
}
function aiBegin(mode,revision=""){
 if(aiBusy)return;aiError="";
 try{
  const form=aiReadForm();let c=aiResolvePrompt({...form,prompt:[form.prompt,revision].filter(Boolean).join("\n")});const pool=aiAllowed(c);
  aiDraft=c;state.aiPrefs=c;persist();
  if(mode==="offline"){aiResult={config:c,sessions:aiOffline(c,pool),source:"Offline smart planner",mode};aiRevision="";renderAI();return}
  if(mode==="manual"){aiManualPrompt=aiPrompt(c,pool,revision);aiShowManual(c,pool);return}
  const cfg=aiConfig();if(!cfg.hasKey){toast("Connect an AI provider first, or use offline / ChatGPT import.");aiShowSettings();return}
  if(!confirm("Send your programme instructions and eligible exercise list to "+(cfg.provider==="openai"?"OpenAI":"Gemini")+"? API usage may incur charges."))return;
  const id="ai-"+(++aiRequestSerial);aiBusy={id,config:c,pool,provider:cfg.provider==="openai"?"OpenAI":"Gemini"};renderAI();
  AndroidBridge.requestAi(id,aiPrompt(c,pool,revision));
 }catch(e){aiError=e.message;aiBusy=null;if(page==="ai")aiRenderResults()}
}
function aiShowManual(c,pool){
 modal("Use ChatGPT without an API key",'<p>Copy the generated prompt into your ChatGPT chat. Copy its JSON reply and paste it here; the app validates and builds the editable sessions.</p><textarea id="aiCopyPrompt" readonly rows="6">'+esc(aiManualPrompt)+'</textarea><button data-ai="copyPrompt" class="block">Copy programme prompt</button><label class="field"><span>Paste JSON reply</span><textarea id="aiPaste" rows="7" placeholder="{ &quot;sessions&quot;: [...] }"></textarea></label><button class="primary block" id="aiImport">Build classes from reply</button>');
 $("#aiImport").onclick=()=>{try{aiResult={config:c,sessions:aiParseResponse($("#aiPaste").value,c,pool,"Imported AI response"),source:"Imported AI response",mode:"manual"};aiError="";$("#dialog").close();renderAI();toast("Programme imported")}catch(e){toast(e.message)}}
}
window.aiNativeResult=(id,ok,payload)=>{if(!aiBusy||id!==aiBusy.id)return;let r=aiBusy;aiBusy=null;try{if(!ok)throw Error(payload);aiResult={config:r.config,sessions:aiParseResponse(payload,r.config,r.pool,r.provider+" AI"),source:r.provider+" AI",mode:"cloud"};aiError="";aiRevision="";}catch(e){aiError=e.message}if(page==="ai")renderAI();else toast(ok&&!aiError?"AI programme ready":aiError||"AI generation failed")};
function aiSaveSessions(items){for(const p of items){const item={...clone(p),savedAt:new Date().toISOString()};const i=state.saved.findIndex(x=>x.id===item.id);if(i<0)state.saved.unshift(item);else state.saved[i]=item}persist();toast(items.length===1?"Class saved":"All "+items.length+" classes saved")}
document.addEventListener("click",e=>{const b=e.target.closest("[data-ai]");if(!b)return;const a=b.dataset.ai,i=Number(b.dataset.i)||0;
 if(a==="cloud"||a==="offline"||a==="manual"){if($("#aiForm")?.reportValidity&&!$("#aiForm").reportValidity())return;aiBegin(a);return}
 if(a==="settings"){aiShowSettings();return}
 if(a==="keyPage"){let p=$("#aiConfigForm")?.elements.provider.value||"gemini";if(window.AndroidBridge)AndroidBridge.openAiKeyPage(p);return}
 if(a==="removeKey"){if(window.AndroidBridge&&confirm("Remove the saved API key from this device?")){AndroidBridge.clearAiConfig();$("#dialog").close();renderAI();toast("AI key removed")}return}
 if(a==="cancel"){if(aiBusy&&window.AndroidBridge)AndroidBridge.cancelAi(aiBusy.id);aiBusy=null;aiError="";aiRenderResults();return}
 if(a==="copyPrompt"){if(window.AndroidBridge){AndroidBridge.copyText(aiManualPrompt);toast("Prompt copied")}else if(navigator.clipboard)navigator.clipboard.writeText(aiManualPrompt).then(()=>toast("Prompt copied"));else{$("#aiCopyPrompt").select();document.execCommand("copy")}return}
 if(!aiResult)return;
 if(a==="open"){if(editPlanConfirm()){state.plan=clone(aiResult.sessions[i]);state.config={...state.config,name:state.plan.name,...Object.fromEntries(["level","kit","style","complex","minutes","stations","work","rest","warm","cool"].map(k=>[k,aiResult.config[k]]))};persist();go("planner")}return}
 if(a==="save"){aiSaveSessions([aiResult.sessions[i]]);return}if(a==="saveAll"){aiSaveSessions(aiResult.sessions);return}
 if(a==="regenerate"){aiBegin(aiResult.mode);return}
 if(a==="revise"){aiBegin(aiResult.mode,aiRevision);return}
});
