(()=>{"use strict";
const $=id=>document.getElementById(id);
const endpoint="/api/community/song-comments";
const list=$("commentsList"),status=$("commentsStatus"),form=$("commentForm"),more=$("commentsMore"),auth=$("commentsAuth");
let selected=null,member=null,cursor=null,requestId=0,busy=false;
const note=text=>{status.textContent=text||""};
async function request(url,options={}){
 const response=await fetch(url,{credentials:"same-origin",cache:"no-store",...options});
 const data=await response.json().catch(()=>({error:"The comments service is unavailable."}));
 if(!response.ok)throw Error(data.error||"The request could not be completed.");
 return data;
}
function renderComment(c){
 const row=document.createElement("article");row.className="song-comment";
 const head=document.createElement("div");head.className="song-comment-head";
 const author=document.createElement("strong");author.textContent=c.name+" (@"+c.handle+")";
 if(c.role==="admin"){const crown=document.createElement("span");crown.className="song-comment-admin";crown.textContent="🎩 RINGMASTER";author.append(" ",crown)}
 const when=document.createElement("time");when.textContent=c.at+" UTC";
 head.append(author,when);
 if(member&&member.handle!==c.handle){
  const report=document.createElement("button");report.type="button";report.className="song-comment-report";report.textContent="Report";
  report.setAttribute("aria-label","Report comment from "+c.name);
  report.addEventListener("click",async()=>{
   report.disabled=true;
   try{
    await request(endpoint+"?action=report",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:c.id})});
    report.textContent="Reported";note("Report sent to Midway moderators.");
   }catch(e){report.disabled=false;note(e.message)}
  });
  head.append(report);
 }
 const body=document.createElement("p");body.textContent=c.text;body.className="song-comment-text";
 row.append(head,body);return row;
}
async function load(append=false){
 if(!selected||busy)return;
 busy=true;const version=++requestId,song=selected.id;
 if(!append){list.replaceChildren();cursor=null;note("Loading "+song+" comments…");}
 more.disabled=true;
 try{
  const url=new URL(endpoint,location.origin);
  url.searchParams.set("action","list");url.searchParams.set("song",song);
  if(append&&cursor)url.searchParams.set("before",String(cursor));
  const data=await request(url);
  if(version!==requestId||song!==selected?.id)return;
  if(!data.comments?.length&&!append){
   const empty=document.createElement("p");empty.className="song-comments-empty";
   empty.textContent="No comments yet. Be the first to share what this track means to you.";
   list.append(empty);
  }else{
   for(const c of data.comments||[])list.append(renderComment(c));
  }
  cursor=data.next||null;more.hidden=!cursor;note("");
 }catch(e){if(version===requestId)note(e.message)}
 finally{busy=false;more.disabled=false}
}
async function session(){
 try{const r=await request("/api/community?action=me");member=r.member||null}
 catch{member=null}
 form.hidden=!member;auth.hidden=!!member;
 if(member)$("commentsUser").textContent="as @"+member.handle;
 if(selected)load();
}
document.addEventListener("midway-song-selected",event=>{
 const t=event.detail;
 if(!t||!t.id)return;
 selected=t;cursor=null;busy=false;requestId++;
 $("commentsTrack").textContent=t.title+" · "+t.album;
 form.querySelector("textarea").value="";more.hidden=true;
 load();
});
form.addEventListener("submit",async event=>{
 event.preventDefault();if(!selected||!member)return;
 const text=$("commentText").value.trim();if(!text)return;
 const song=selected.id,submit=$("commentSubmit");
 submit.disabled=true;note("Posting your comment…");
 try{
  await request(endpoint+"?action=post",{
   method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({song,text})
  });
  $("commentText").value="";note("Your comment was posted.");
  if(selected?.id===song)load();
 }catch(e){note(e.message)}
 finally{submit.disabled=false}
});
more.addEventListener("click",()=>load(true));
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&selected){session()}});
session();
})();