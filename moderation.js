(()=>{"use strict";
const $=id=>document.getElementById(id);
const state={role:null,tab:"reports",pending:null,artistState:"pending"};
const status=(message,isError=false)=>{const e=$("modStatus");e.textContent=message;e.classList.toggle("members-error",isError);e.hidden=!message;};
const api=async(action,body)=>{
 const isPost=body!==undefined;
 const [endpoint,...extra]=action.split("&");
 const url="/api/community?action="+encodeURIComponent(endpoint)+(extra.length?"&"+extra.join("&"):"");
 const response=await fetch(url,{method:isPost?"POST":"GET",credentials:"same-origin",cache:"no-store",
  headers:isPost?{"content-type":"application/json","accept":"application/json"}:{"accept":"application/json"},
  ...(isPost?{body:JSON.stringify(body)}:{})});
 const result=await response.json().catch(()=>({error:"Service unavailable."}));
 if(!response.ok)throw Error(result.error||"Request failed.");return result;
};
const el=(tag,className="",text="")=>{
 const n=document.createElement(tag);if(className)n.className=className;
 if(text!==undefined&&text!==null)n.textContent=String(text);return n;
};
const appendText=(parent,tag,label,value)=>{
 const container=el(tag,"mod-detail");
 container.append(el("strong","",label+": "),document.createTextNode(String(value??"")));
 parent.append(container);return container;
};
const btn=(label,action,record,extra={})=>{
 const b=el("button","mod-action",label);
 b.type="button";b.addEventListener("click",()=>confirmAction(label,action,record,extra));
 return b;
};
const empty=(container,message)=>container.replaceChildren(el("p","mod-empty",message));
const safeTime=value=>value?String(value)+" UTC":"";
function renderStats(data){
 const grid=$("modStats");grid.replaceChildren();
 for(const [name,value] of Object.entries({Reports:data.reports,Members:data.members,Muted:data.muted,Messages:data.messages})){
  const box=el("div","mod-stat");box.append(el("strong","",value),el("span","",name));grid.append(box);
 }
}
async function reports(){
 const data=await api("mod_reports");const out=$("modReportsList");out.replaceChildren();
 if(!data.reports?.length)return empty(out,"No outstanding reports. The tent is quiet.");
 for(const m of data.reports){
  const card=el("article","mod-card");
  const head=el("div","mod-card-header");
  head.append(el("strong","",m.display_name+" (@"+m.handle+")"),el("span","mod-flag",m.reports+" report"+(m.reports===1?"":"s")));
  card.append(head,el("p","mod-message",m.body));
  appendText(card,"p","Message",m.message_id);
  appendText(card,"p","Reported",safeTime(m.latest_report));
  const actions=el("div","mod-actions");
  actions.append(btn("REMOVE MESSAGE","mod_remove",{id:m.message_id,label:"Message #"+m.message_id},{}));
  actions.append(btn("DISMISS REPORTS","mod_resolve",{id:m.message_id,label:"Reports on #"+m.message_id},{}));
  card.append(actions);out.append(card);
 }
}
async function messages(){
 const data=await api("mod_messages");const out=$("modMessagesList");out.replaceChildren();
 if(!data.messages?.length)return empty(out,"No messages posted yet.");
 for(const m of data.messages){
  const card=el("article","mod-card");
  const head=el("div","mod-card-header");
  head.append(el("strong","",m.display_name+" (@"+m.handle+")"),el("span","",safeTime(m.created_at)));
  card.append(head,el("p","mod-message",m.body));
  appendText(card,"p","Message ID",m.id);
  if(m.is_removed)card.append(el("strong","mod-flag","REMOVED"));
  const actions=el("div","mod-actions");
  if(m.is_removed){
   if(state.role==="admin")actions.append(btn("RESTORE","mod_restore",{id:m.id,label:"Message #"+m.id},{}));
  }else actions.append(btn("REMOVE","mod_remove",{id:m.id,label:"Message #"+m.id},{}));
  card.append(actions);out.append(card);
 }
}
async function members(){
 const q=$("memberQuery").value.trim();
 const data=await api("mod_users"+(q?"&q="+encodeURIComponent(q):""));
 const out=$("modMembersList");out.replaceChildren();
 if(!data.users?.length)return empty(out,"No members matched that search.");
 for(const user of data.users){
  const card=el("article","mod-card");
  card.append(el("h3","",user.display_name+" (@"+user.handle+")"));
  appendText(card,"p","Role",user.role);
  appendText(card,"p","Status",user.is_disabled?"BANNED":user.muted_until&&Date.parse(user.muted_until.replace(" ","T")+"Z")>Date.now()?"MUTED until "+safeTime(user.muted_until):"Active");
  appendText(card,"p","Joined",safeTime(user.created_at));
  const actions=el("div","mod-actions");
  if(user.role==="admin"){
   actions.append(el("span","members-small","Administrator · protected account"));
  }else if(user.role==="moderator"&&state.role!=="admin"){
   actions.append(el("span","members-small","Staff account · administrator controls only"));
  }else{
   if(!user.is_disabled){
    if(user.muted_until&&Date.parse(user.muted_until.replace(" ","T")+"Z")>Date.now())actions.append(btn("UNMUTE","mod_unmute",{id:user.id,label:user.handle},{}));
    else{
     for(const hours of [1,24,168])actions.append(btn("MUTE "+(hours===168?"7D":hours+"H"),"mod_mute",{id:user.id,label:user.handle},{hours}));
    }
    actions.append(btn("BAN ACCOUNT","mod_disable",{id:user.id,label:user.handle},{}));
   }else actions.append(btn("RESTORE ACCOUNT","mod_enable",{id:user.id,label:user.handle},{}));
   if(state.role==="admin"){
    if(user.role==="member")actions.append(btn("MAKE MODERATOR","mod_role",{id:user.id,label:user.handle},{role:"moderator"}));
    else if(user.role==="moderator")actions.append(btn("REVOKE MODERATOR","mod_role",{id:user.id,label:user.handle},{role:"member"}));
   }
  }
  card.append(actions);out.append(card);
 }
}
async function audit(){
 const data=await api("mod_audit");const out=$("modAuditList");out.replaceChildren();
 if(!data.events?.length)return empty(out,"No recorded staff actions yet.");
 for(const a of data.events){
  const row=el("article","mod-card");
  row.append(el("strong","",a.actor+" · "+a.action));
  appendText(row,"p","Target ID",a.target_id);
  appendText(row,"p","When",safeTime(a.created_at));
  if(a.note)appendText(row,"p","Reason",a.note);
  out.append(row);
 }
}

const link=(url,label)=>{
 const a=el("a","mod-artist-link",label);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;
};
async function artists(){
 if(state.role!=="admin")throw Error("Only administrators can review artist applications.");
 const data=await api("artist_admin_list&state="+encodeURIComponent(state.artistState));
 const out=$("modArtistsList");out.replaceChildren();
 if(!data.artists?.length)return empty(out,"No "+(state.artistState==="all"?"":state.artistState+" ")+"artist requests to review.");
 for(const item of data.artists){
  const card=el("article","mod-card");
  const head=el("div","mod-card-header");
  head.append(el("h3","",item.name),el("span","mod-flag",String(item.status).toUpperCase()));
  card.append(head);
  appendText(card,"p","Submitted",safeTime(item.created));
  appendText(card,"p","Email notification",item.notification);
  if(item.description)appendText(card,"p","Artist introduction",item.description);
  const channel=el("p","mod-detail");channel.append(el("strong","","YouTube channel: "),link(item.channel,item.channel));card.append(channel);
  const videoList=el("div","mod-artist-videos");
  for(const [index,url] of (item.videos||[]).entries()){
   if(typeof url!=="string"||!/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/.test(url))continue;
   videoList.append(link(url,"▶ PERFORMANCE "+(index+1)+" ↗"));
  }
  card.append(videoList);
  if(item.email)appendText(card,"p","Reply email (private)",item.email);
  const actions=el("div","mod-actions");
  const record={id:item.id,label:item.name+" (request #"+item.id+")"};
  if(item.status!=="approved")actions.append(btn("✓ APPROVE & FEATURE","artist_admin_update",record,{status:"approved"}));
  if(item.status!=="declined")actions.append(btn("DECLINE REQUEST","artist_admin_update",record,{status:"declined"}));
  if(item.status!=="pending")actions.append(btn("RETURN TO PENDING","artist_admin_update",record,{status:"pending"}));
  card.append(actions);out.append(card);
 }
}
async function songcomments(){
 const data=await api("mod_song_comments");
 const out=$("modSongcommentsList");out.replaceChildren();
 if(!data.comments?.length)return empty(out,"No song comments yet. The audience is quiet.");
 for(const c of data.comments){
  const card=el("article","mod-card");
  const heading=el("div","mod-card-header");
  heading.append(el("strong","",c.display_name+" (@"+c.handle+")"),el("span","mod-flag",c.song_id));
  card.append(heading,el("p","mod-message",c.body));
  appendText(card,"p","Posted",safeTime(c.created_at));
  if(c.is_removed)card.append(el("strong","mod-flag","REMOVED"));
  if(c.reports)card.append(el("strong","mod-flag",c.reports+" REPORT(S)"));
  const acts=el("div","mod-actions");
  const item={id:c.id,label:"Comment #"+c.id+" on "+c.song_id};
  if(c.is_removed){
   if(state.role==="admin")acts.append(btn("RESTORE","mod_song_restore",item));
  }else{
   if(c.author_role==="member"||state.role==="admin")acts.append(btn("REMOVE","mod_song_remove",item));
   if(c.reports)acts.append(btn("DISMISS REPORTS","mod_song_dismiss",item));
  }
  card.append(acts);out.append(card);
 }
}
function toLocal(iso){
 if(!iso)return "";
 const d=new Date(iso);if(!Number.isFinite(d.getTime()))return "";
 const n=v=>String(v).padStart(2,"0");
 return d.getFullYear()+"-"+n(d.getMonth()+1)+"-"+n(d.getDate())+"T"+n(d.getHours())+":"+n(d.getMinutes());
}
async function shows(){
 if(state.role!=="admin")throw Error("Only administrators can schedule shows.");
 const data=await api("midway_show_admin");const show=data.show||{};
 $("midwayEventTitle").value=show.title||"";
 $("midwayEventArtist").value=show.artist||"";
 $("midwayEventUrl").value=show.youtube_url||"";
 $("midwayEventStart").value=toLocal(show.start_at);
 $("midwayEventEnd").value=toLocal(show.end_at);
 $("midwayEventEnabled").checked=!!show.enabled;
 $("midwayEventStatus").textContent=show.enabled?"The current show is published.":"No live show is published.";
}
async function overview(){
 const data=await api("mod_overview");state.role=data.role;
 $("artistAdminTab").hidden=state.role!=="admin";
 $("midwayShowsTab").hidden=state.role!=="admin";
 $("modIdentity").textContent="Signed in as "+state.role.toUpperCase();
 renderStats(data.overview);
}
const loads={reports,messages,members,audit,artists,songcomments,shows};
async function refresh(){
 try{await overview();await loads[state.tab]();status("");}
 catch(error){status(error.message,true);if(/access|sign in/i.test(error.message))$("modPanel").hidden=true;}
}
function selectTab(tab){
 if(!loads[tab])return;state.tab=tab;
 for(const button of document.querySelectorAll(".mod-tabs [data-tab]"))button.setAttribute("aria-pressed",String(button.dataset.tab===tab));
 for(const name of Object.keys(loads))$("mod"+name[0].toUpperCase()+name.slice(1)).hidden=name!==tab;
 refresh();
}
function confirmAction(label,action,record,extra){
 state.pending={action,id:record.id,...extra};
 $("modConfirmDetail").textContent=label+" — "+record.label+". Confirm before applying this change.";
 $("modReason").value="";
 $("modConfirm").hidden=false;$("modReason").focus();
}
const close=()=>{state.pending=null;$("modConfirm").hidden=true;};
$("modCancel").addEventListener("click",close);
$("modConfirm").addEventListener("click",e=>{if(e.target===$("modConfirm"))close()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("modConfirm").hidden)close()});
$("modApply").addEventListener("click",async()=>{
 if(!state.pending)return;
 const button=$("modApply");button.disabled=true;
 try{
  await api(state.pending.action,{...state.pending,reason:$("modReason").value.trim()});
  close();status("Action completed successfully.");await refresh();
 }catch(error){status(error.message,true);}
 finally{button.disabled=false;}
});
$("refreshMod").addEventListener("click",refresh);
$("memberSearch").addEventListener("submit",e=>{e.preventDefault();selectTab("members");});
for(const b of document.querySelectorAll(".mod-tabs [data-tab]"))b.addEventListener("click",()=>selectTab(b.dataset.tab));
for(const b of document.querySelectorAll("[data-artist-state]"))b.addEventListener("click",()=>{
 state.artistState=b.dataset.artistState;
 for(const x of document.querySelectorAll("[data-artist-state]"))x.setAttribute("aria-pressed",String(x===b));
 if(state.tab==="artists")refresh();
});
$("midwayShowForm").addEventListener("submit",async e=>{
 e.preventDefault();const button=e.currentTarget.querySelector("[type=submit]");
 const start=$("midwayEventStart").value,end=$("midwayEventEnd").value;
 const enabled=$("midwayEventEnabled").checked;
 const payload={
  title:$("midwayEventTitle").value.trim(),
  artist:$("midwayEventArtist").value.trim(),
  url:$("midwayEventUrl").value.trim(),
  start:start?new Date(start).toISOString():"",
  end:end?new Date(end).toISOString():"",
  enabled
 };
 button.disabled=true;
 try{
  await api("midway_show_save",payload);
  $("midwayEventStatus").textContent=enabled?"Show published on the Big Top marquee.":"Schedule saved but not published.";
 }catch(error){$("midwayEventStatus").textContent=error.message}
 finally{button.disabled=false}
});
$("midwayEventCancel").addEventListener("click",async()=>{
 if(!confirm("Remove the current show from the public marquee?"))return;
 try{await api("midway_show_save",{title:"",artist:"",url:"",start:"",end:"",enabled:false});await shows()}
 catch(error){$("midwayEventStatus").textContent=error.message}
});
(async()=>{
 try{
  const current=await api("me");
  if(!current.member||!["admin","moderator"].includes(current.member.role))throw Error("Staff access required. Sign in using an authorized Midway account.");
  $("modPanel").hidden=false;await refresh();
 }catch(error){status(error.message,true);}
})();
})();