/* The Living Midway — harmless, non-monetary discoveries.
   Local progress works for guests. Signed-in member progress syncs to D1. */
(()=>{"use strict";
const STORE="cottonmouth-midway-discoveries-v1";
const DEFS={
 entered:{name:"Through the Gates",tickets:10,desc:"You stepped into the Midway."},
 moon:{name:"Moon Watcher",tickets:25,desc:"You noticed what was watching back."},
 gary:{name:"Gary Knows",tickets:40,desc:"You found the tent nobody talks about."},
 night:{name:"After Dark",tickets:20,desc:"You visited when the lights changed."},
 bigtop:{name:"Center Ring Guest",tickets:15,desc:"You visited the Big Top."},
 music:{name:"Record Crate Diver",tickets:15,desc:"You explored the Music Tent."},
 games:{name:"Midway Player",tickets:15,desc:"You stepped into the Games Tent."},
 funhouse:{name:"Mirror Walker",tickets:15,desc:"You entered the Funhouse."},
 freakshow:{name:"Freakshow Family",tickets:15,desc:"You visited the Freak Show."},
 merch:{name:"Souvenir Hunter",tickets:15,desc:"You visited the Merch Tent."}
};
let unlocked=new Set(),member=null;
try{const arr=JSON.parse(localStorage.getItem(STORE)||"[]");if(Array.isArray(arr))unlocked=new Set(arr.filter(x=>Object.hasOwn(DEFS,x)))}catch{}
const $=id=>document.getElementById(id);
const total=()=>[...unlocked].reduce((a,id)=>a+DEFS[id].tickets,0);
const showToast=(message)=>{
 let el=$("midwayToast");
 if(!el){el=document.createElement("div");el.id="midwayToast";el.className="midway-toast";el.setAttribute("role","status");el.setAttribute("aria-live","polite");document.body.append(el)}
 el.textContent=message;el.classList.add("visible");
 clearTimeout(el._timer);el._timer=setTimeout(()=>el.classList.remove("visible"),4300);
};
function render(){
 const number=$("midwayTicketCount");if(number)number.textContent=String(total());
 const rows=$("midwayBadgeList");if(rows){
  rows.replaceChildren();
  for(const [id,def] of Object.entries(DEFS)){
   const li=document.createElement("li");
   li.className=unlocked.has(id)?"unlocked":"locked";
   li.textContent=(unlocked.has(id)?"🎟 ":"🔒 ")+def.name+(unlocked.has(id)?" · +"+def.tickets:"")+" — "+(unlocked.has(id)?def.desc:"Not yet discovered");
   rows.append(li);
  }
 }
 const memberBadges=$("memberMidwayBadges");
 if(memberBadges){
  memberBadges.replaceChildren();
  for(const [id,def] of Object.entries(DEFS)){
   const li=document.createElement("li");
   li.textContent=(unlocked.has(id)?"✅ "+def.name+" · +"+def.tickets+" tickets":"🔒 "+def.name+" — undiscovered");
   memberBadges.append(li);
  }
 }
 const memberDisplay=$("memberMidwayTickets");
 if(memberDisplay)memberDisplay.textContent=total()+" fictional tickets · "+unlocked.size+" of "+Object.keys(DEFS).length+" discoveries";
}
function save(){
 try{localStorage.setItem(STORE,JSON.stringify([...unlocked]))}catch{}
 render();
}
async function cloudSave(id){
 if(!member)return;
 try{await fetch("/api/community?action=midway_unlock",{method:"POST",credentials:"same-origin",keepalive:true,
  headers:{"content-type":"application/json"},body:JSON.stringify({badge:id})})}catch{}
}
function unlock(id,quiet=false){
 if(!Object.hasOwn(DEFS,id)||unlocked.has(id))return;
 unlocked.add(id);save();cloudSave(id);
 if(!quiet)showToast("🎟 "+DEFS[id].name+" · +"+DEFS[id].tickets+" Midway tickets");
}
async function sync(){
 try{
  const r=await fetch("/api/community?action=me",{credentials:"same-origin",cache:"no-store"});
  if(!r.ok)return;const payload=await r.json();
  member=payload.member||null;
  if(!member)return;
  const progress=await fetch("/api/community?action=midway_progress",{credentials:"same-origin",cache:"no-store"});
  if(progress.ok){
   const data=await progress.json();
   for(const b of data.badges||[])if(Object.hasOwn(DEFS,b.id))unlocked.add(b.id);
   save();
  }
  for(const id of unlocked)cloudSave(id);
 }catch{}
}
function sentence(){
 const recent=localStorage.getItem("midway-greeting-visited");
 const hour=new Date().getHours();
 const first=!recent;
 try{localStorage.setItem("midway-greeting-visited","yes")}catch{}
 if(first)return "Heh heh heh... A new face at the gates. Watch your step—the floor ain't always ground.";
 if(hour>=20||hour<5)return "Back after dark? Heh... good. The Midway's been expecting you.";
 return ["Well, look who came crawling back to the Midway.","Every ride's got a price. Tonight it's just your curiosity.","The gates never really closed. Welcome home, freak."][Math.floor(Math.random()*3)];
}
function greet(){
 const p=$("midwayGreeting");if(!p)return;
 p.textContent=sentence();
 p.closest(".midway-greeting")?.classList.add("open");
}
function setupHome(){
 const hour=new Date().getHours(),isNight=hour>=19||hour<6;
 if(isNight){document.body.classList.add("midway-after-dark");unlock("night",true)}
 const nightPreview=$("midwayNightPreview");
 if(nightPreview){
  if(isNight){nightPreview.textContent="🌕 AFTER DARK";nightPreview.disabled=true;nightPreview.title="The Midway changes automatically after sunset.";}
  else nightPreview.addEventListener("click",()=>{
   const night=document.body.classList.toggle("midway-after-dark");
   nightPreview.setAttribute("aria-pressed",String(night));
   nightPreview.textContent=night?"🌅 DAY":"🌒 NIGHT";
   showToast(night?"Night preview enabled — the Midway changes after dark.":"Daylight restored.");
  });
 }
 const greetBox=$("midwayGreetingBox");
 $("midwayGreetingClose")?.addEventListener("click",()=>greetBox?.classList.remove("open"));
 $("midwaySpeak")?.addEventListener("click",()=>{
  const line=$("midwayGreeting")?.textContent;
  if(!line||!("speechSynthesis" in window))return showToast("Voice playback is unavailable on this device.");
  speechSynthesis.cancel();const speech=new SpeechSynthesisUtterance(line);
  speech.rate=.82;speech.pitch=.66;speech.volume=.85;
  speechSynthesis.speak(speech);
 });
 $("midwayTicketToggle")?.addEventListener("click",()=>{
  const panel=$("midwayTicketPanel");if(!panel)return;
  const open=panel.hidden;panel.hidden=!open;
  $("midwayTicketToggle").setAttribute("aria-expanded",String(open));
  render();
 });
 $("midwayTicketClose")?.addEventListener("click",()=>{
  $("midwayTicketPanel").hidden=true;
  $("midwayTicketToggle")?.setAttribute("aria-expanded","false");
 });
 let moons=0;
 $("midwayMoon")?.addEventListener("click",()=>{
  moons++;if(moons===1)showToast("Something watches from above...");
  if(moons===3)showToast("Three knocks. The moon blinks.");
  if(moons>=5){unlock("moon");$("midwayMoon").textContent="🌑";moons=0;}
 });
 $("midwayGary")?.addEventListener("click",()=>{
  unlock("gary");$("midwaySecretText").textContent="We don't talk about that tent. If the banjo starts playing... the safe word is Gary.";
  $("midwaySecretDialog").hidden=false;
 });
 $("midwaySecretClose")?.addEventListener("click",()=>$("midwaySecretDialog").hidden=true);
 $("midwaySecretDialog")?.addEventListener("click",e=>{if(e.target===$("midwaySecretDialog"))e.currentTarget.hidden=true});
 document.addEventListener("keydown",e=>{if(e.key==="Escape")$("midwaySecretDialog").hidden=true});
 document.addEventListener("midway-entered",()=>{unlock("entered");greet()});
 // Mark attraction when its corresponding sign is actually clicked.
 for(const [target,badge] of Object.entries({"bigtop.html":"bigtop","music.html":"music","games.html":"games","funhouse.html":"funhouse","freakshow.html":"freakshow","merch.html":"merch"})){
  document.querySelectorAll('a[href="'+target+'"]').forEach(a=>a.addEventListener("click",()=>unlock(badge,true)));
 }
}
const page=location.pathname.replace(/\/$/,"").split("/").pop().replace(/\.html$/,"");
if(!page||page==="index")setupHome();
if(Object.hasOwn({bigtop:1,music:1,games:1,funhouse:1,freakshow:1,merch:1},page))unlock(page,true);
render();sync();
})();
