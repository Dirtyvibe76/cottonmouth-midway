(()=>{"use strict";
const $=id=>document.getElementById(id);
const notice=$("membersNotice"),auth=$("memberAuth"),chat=$("membersChat"),log=$("chatLog");
let member=null,last=0,poll=null,loading=false;
const api=async(action,body)=>{
  const isPost=body!==undefined;
  const r=await fetch("/api/community?action="+encodeURIComponent(action),{
    method:isPost?"POST":"GET",
    credentials:"same-origin",
    cache:"no-store",
    headers:isPost?{"content-type":"application/json","accept":"application/json"}:{"accept":"application/json"},
    ...(isPost?{body:JSON.stringify(body)}:{})
  });
  const result=await r.json().catch(()=>({error:"The Midway service is unavailable."}));
  if(!r.ok)throw Error(result.error||"The request could not be completed.");
  return result;
};
const setNotice=(msg,error=false)=>{notice.textContent=msg;notice.classList.toggle("members-error",error);notice.hidden=!msg;};
function showAuth(){$("passwordSection").hidden=true;$("staffEntrance").hidden=true;member=null;if(poll){clearInterval(poll);poll=null}auth.hidden=false;chat.hidden=true;}
function showChat(u){member=u;$("passwordSection").hidden=false;$("staffEntrance").hidden=!(u.role==="moderator"||u.role==="admin");auth.hidden=true;chat.hidden=false;last=0;log.replaceChildren();$("memberIdentity").textContent="Signed in as "+u.name+" (@"+u.handle+")";setNotice("");loadMessages();poll=setInterval(()=>{if(!document.hidden)loadMessages()},6500);}
function addMessage(m){
  const row=document.createElement("article");row.className="members-chat-row";
  const head=document.createElement("div");head.className="members-message-top";
  const who=document.createElement("strong");who.textContent=m.name+" (@"+m.handle+")";
  const time=document.createElement("time");time.textContent=m.at+" UTC";
  head.append(who,time);
  if(member && m.handle!==member.handle){
    const report=document.createElement("button");report.type="button";report.className="members-report";report.textContent="Report";report.setAttribute("aria-label","Report message from "+m.name);
    report.addEventListener("click",async()=>{report.disabled=true;try{await api("report",{messageId:m.id});report.textContent="Reported"}catch(e){setNotice(e.message,true);report.disabled=false}});
    head.append(report);
  }
  const body=document.createElement("p");body.textContent=m.text;
  row.append(head,body);log.append(row);
}
async function loadMessages(){
 if(loading||!member)return;loading=true;
 try{
   const out=await api("messages");
   const wasAtBottom=log.scrollTop+log.clientHeight>=log.scrollHeight-80;
   if(!last&&(!out.messages||!out.messages.length)){const p=document.createElement("p");p.className="members-empty";p.textContent="You're the first to arrive. Say hello!";log.append(p);}
   if(out.messages?.length){
     log.querySelector(".members-empty")?.remove();
     for(const m of out.messages){if(m.id>last){addMessage(m);last=m.id}}
     while(log.children.length>80)log.firstChild.remove();
     if(wasAtBottom)log.scrollTop=log.scrollHeight;
   }
 }catch(e){if(e.message.includes("Sign in")){showAuth();setNotice("Your session has ended. Sign in again.",true)}else setNotice(e.message,true)}
 finally{loading=false}
}
async function initialize(){
 try{
   const health=await api("status");if(!health.ready)throw Error("Not configured");
   const me=await api("me");if(me.member)showChat(me.member);else{showAuth();setNotice("The Members Tent is open. Come on in!")}
 }catch{auth.hidden=true;chat.hidden=true;setNotice("The Members Tent is being prepared. Accounts and chat are not open yet.",true)}
}
$("registerForm").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget;const button=form.querySelector("button[type=submit]");button.disabled=true;
 const values=Object.fromEntries(new FormData(form));values.adult=!!form.querySelector("[name=adult]").checked;values.rules=!!form.querySelector("[name=rules]").checked;
 try{const r=await api("register",values);form.reset();showChat(r.member)}
 catch(err){setNotice(err.message,true)}finally{button.disabled=false}
});
$("loginForm").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget,button=form.querySelector("button[type=submit]");button.disabled=true;
 try{const v=Object.fromEntries(new FormData(form));const r=await api("login",v);form.reset();showChat(r.member)}
 catch(err){setNotice(err.message,true)}finally{button.disabled=false}
});
$("logoutBtn").addEventListener("click",async()=>{try{await api("logout",{})}catch{}showAuth();setNotice("Signed out of the Midway.")});
$("messageForm").addEventListener("submit",async e=>{
 e.preventDefault();const input=$("messageText"),text=input.value.trim();if(!text)return;
 const button=e.currentTarget.querySelector("button");button.disabled=true;
 try{await api("send",{text});input.value="";setNotice("");await loadMessages();}
 catch(err){setNotice(err.message,true)}finally{button.disabled=false;input.focus()}
});
$("passwordForm").addEventListener("submit",async event=>{
 event.preventDefault();
 const form=event.currentTarget,button=form.querySelector("button[type=submit]");
 const oldPassword=$("currentPassword").value,newPassword=$("newPassword").value;
 const confirmPassword=$("confirmPassword").value,feedback=$("passwordStatus");
 if(newPassword!==confirmPassword){feedback.textContent="New passwords do not match.";return}
 if(newPassword.length<12||newPassword.length>128){feedback.textContent="New password must be 12–128 characters.";return}
 button.disabled=true;feedback.textContent="Updating password…";
 try{
  const result=await api("change_password",{oldPassword,newPassword});
  form.reset();feedback.textContent=result.message||"Password updated.";
 }catch(error){feedback.textContent=error.message}
 finally{button.disabled=false}
});
initialize();
})();