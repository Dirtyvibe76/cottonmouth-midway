// Midway Members — Cloudflare Pages Function. All user content is untrusted.
// Requires the existing ARTIST_REQUESTS_DB D1 binding plus COMMUNITY_AUTH_SECRET.
// The form stays closed until the database schema and secret are configured.
const enc=new TextEncoder();
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const respond=(value,status=200,extra={})=>new Response(JSON.stringify(value),{status,headers:{...headers,...extra}});
const bad=(message,status=400)=>respond({error:message},status);
const db=e=>e.ARTIST_REQUESTS_DB;
const getSecret=e=>e.COMMUNITY_AUTH_SECRET;
const timestamp=()=>new Date().toISOString().replace("T"," ").slice(0,19);
const plusDays=(d)=>new Date(Date.now()+d*86400000).toISOString().replace("T"," ").slice(0,19);
const hex=a=>Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,"0")).join("");
const sha=async s=>hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const random=()=>{const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return hex(bytes)};
const ipKey=async(request,env)=>sha(getSecret(env)+"|"+(request.headers.get("cf-connecting-ip")||"unknown"));
const cookie=request=>(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("midway_session="))?.slice(15)||"";
const cookieOpts="; Path=/api/community; HttpOnly; Secure; SameSite=Lax; Max-Age=604800";
const clearCookie="midway_session=; Path=/api/community; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
const safeGet=async env=>{if(!db(env)||!getSecret(env)||getSecret(env).length<24)return false;
  try{await db(env).prepare("SELECT id FROM community_users LIMIT 1").first();await db(env).prepare("SELECT id FROM community_messages LIMIT 1").first();return true;}catch{return false;}};
const bodyJson=async request=>{
 if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))throw Error("Use JSON.");
 const text=await request.text();if(text.length>2200)throw Error("Request too large.");
 const o=JSON.parse(text);if(!o||typeof o!=="object"||Array.isArray(o))throw Error("Invalid request.");return o;
};
const current=async(request,env)=>{
 const token=cookie(request);if(!/^[0-9a-f]{64}$/.test(token))return null;
 const hash=await sha(token);
 return db(env).prepare(`SELECT u.id,u.handle,u.display_name,u.role,u.muted_until,u.created_at,s.token_hash
  FROM community_sessions s JOIN community_users u ON u.id=s.user_id
  WHERE s.token_hash=? AND s.expires_at>datetime('now') AND u.is_disabled=0`).bind(hash).first();
};
const userView=u=>({id:u.id,handle:u.handle,name:u.display_name,role:u.role,joined:u.created_at});
const newSession=async(userId,env)=>{
 const token=random();
 await db(env).prepare("INSERT INTO community_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)")
   .bind(await sha(token),userId,plusDays(7)).run();
 return token;
};
// Cloudflare Workers cap a single PBKDF2 derivation at 100,000 rounds.
// Stack two native 100k-round stages; incorporate a private site pepper.
const derive=async(password,salt,pepper)=>{
 const initial=await crypto.subtle.importKey("raw",enc.encode(password+"|"+pepper),"PBKDF2",false,["deriveBits"]);
 const round1=await crypto.subtle.deriveBits(
   {name:"PBKDF2",hash:"SHA-256",salt:enc.encode("midway:stage1:"+salt),iterations:100000},initial,256);
 const stage2=await crypto.subtle.importKey("raw",round1,"PBKDF2",false,["deriveBits"]);
 return hex(await crypto.subtle.deriveBits(
   {name:"PBKDF2",hash:"SHA-256",salt:enc.encode("midway:stage2:"+salt),iterations:100000},stage2,256));
};
const recent=async(env,key,kind,minutes)=>{
 const row=await db(env).prepare("SELECT COUNT(*) AS n FROM community_attempts WHERE source_hash=? AND kind=? AND created_at>=datetime('now',?)")
 .bind(key,kind,"-"+minutes+" minutes").first();return row?.n||0;
};
const mark=async(env,key,kind)=>db(env).prepare("INSERT INTO community_attempts(source_hash,kind) VALUES(?,?)").bind(key,kind).run();
export async function onRequest({request,env}){
 const url=new URL(request.url),action=url.searchParams.get("action")||"status",method=request.method;
 if(method!=="GET"&&method!=="POST")return bad("Method not allowed.",405);
 if(method==="POST"){
   if(request.headers.get("origin")!==url.origin)return bad("Invalid request origin.",403);
   if(request.headers.get("sec-fetch-site")&&!["same-origin","none"].includes(request.headers.get("sec-fetch-site")))return bad("Invalid request source.",403);
 }
 if(!await safeGet(env))return bad("The Midway Members booth is not configured yet.",503);
 try{
 if(method==="GET"&&action==="status")return respond({ready:true});
 if(method==="GET"&&action==="me"){
   const u=await current(request,env);return respond({member:u?userView(u):null});
 }
 if(method==="POST"&&action==="register"){
   const b=await bodyJson(request),source=await ipKey(request,env);
   if(await recent(env,source,"signup",1440)>=4)return bad("Registration limit reached for this connection. Try again tomorrow.",429);
   const handle=String(b.handle||"").trim().toLowerCase();
   const name=String(b.name||"").trim();
   const pass=String(b.password||"");
   if(b.website)return respond({ok:true}); // hidden honeypot
   if(!/^[a-z0-9_]{3,24}$/.test(handle)||name.length<2||name.length>40||/[<>\x00-\x1f]/.test(name)||pass.length<12||pass.length>128||b.adult!==true||b.rules!==true)
     return bad("Use a 3–24 character handle, a 2–40 character name, and a password of at least 12 characters. Confirm both checkboxes.");
   await mark(env,source,"signup");
   const salt=random();const hash=await derive(pass,salt,getSecret(env));
   let result;
   try{result=await db(env).prepare("INSERT INTO community_users(handle,display_name,password_salt,password_hash) VALUES(?,?,?,?)")
      .bind(handle,name,salt,hash).run();}
   catch{return bad("That handle is unavailable. Try another.",409);}
   const token=await newSession(result.meta.last_row_id,env);
   return respond({ok:true,member:{id:result.meta.last_row_id,handle,name,role:"member"}},201,{"set-cookie":"midway_session="+token+cookieOpts});
 }
 if(method==="POST"&&action==="login"){
   const b=await bodyJson(request),source=await ipKey(request,env);
   if(await recent(env,source,"login-fail",30)>=12)return bad("Too many unsuccessful attempts. Try again later.",429);
   const handle=String(b.handle||"").trim().toLowerCase(),password=String(b.password||"");
   if(handle.length>24||password.length>128)return bad("Invalid credentials.",401);
   const u=await db(env).prepare("SELECT * FROM community_users WHERE handle=? AND is_disabled=0").bind(handle).first();
   // Always perform a full password derivation to make account enumeration harder.
   const salt=u?.password_salt||"0".repeat(64);
   const digest=await derive(password,salt,getSecret(env));
   if(!u||digest!==u.password_hash){await mark(env,source,"login-fail");return bad("Invalid handle or password.",401);}
   const token=await newSession(u.id,env);
   return respond({ok:true,member:userView(u)},200,{"set-cookie":"midway_session="+token+cookieOpts});
 }
 if(method==="POST"&&action==="logout"){
   const token=cookie(request);if(/^[0-9a-f]{64}$/.test(token))
     await db(env).prepare("DELETE FROM community_sessions WHERE token_hash=?").bind(await sha(token)).run();
   return respond({ok:true},200,{"set-cookie":clearCookie});
 }
 const me=await current(request,env);if(!me)return bad("Sign in to enter the Midway chat.",401);
 if(method==="POST"&&action==="change_password"){
   const b=await bodyJson(request);
   const oldPassword=typeof b.oldPassword==="string"?b.oldPassword:"";
   const newPassword=typeof b.newPassword==="string"?b.newPassword:"";
   if(oldPassword.length>128||newPassword.length<12||newPassword.length>128)
     return bad("Choose a new password of 12–128 characters.");
   if(oldPassword===newPassword)return bad("Use a different new password.");
   const u=await db(env).prepare("SELECT password_salt,password_hash FROM community_users WHERE id=?").bind(me.id).first();
   if(!u)return bad("Account not found.",404);
   const previous=await derive(oldPassword,u.password_salt,getSecret(env));
   if(previous!==u.password_hash)return bad("Current password is incorrect.",403);
   const salt=random();
   const digest=await derive(newPassword,salt,getSecret(env));
   await db(env).prepare("UPDATE community_users SET password_salt=?,password_hash=? WHERE id=?").bind(salt,digest,me.id).run();
   await db(env).prepare("DELETE FROM community_sessions WHERE user_id=? AND token_hash<>?").bind(me.id,me.token_hash).run();
   return respond({ok:true,message:"Password changed. Other sessions have been signed out."});
 }
 const isStaff=me.role==="moderator"||me.role==="admin";
 const isAdmin=me.role==="admin";

 // Midway discoveries: server-defined one-time fictional ticket awards.
 const midwayBadges=Object.freeze({
  entered:10,moon:25,gary:40,night:20,bigtop:15,music:15,
  games:15,funhouse:15,freakshow:15,merch:15
 });
 if(method==="GET"&&action==="midway_progress"){
  const rows=await db(env).prepare("SELECT badge_id,found_at FROM midway_discoveries WHERE user_id=? ORDER BY found_at")
    .bind(me.id).all();
  const badges=(rows.results||[]).filter(r=>Object.hasOwn(midwayBadges,r.badge_id))
    .map(r=>({id:r.badge_id,at:r.found_at,tickets:midwayBadges[r.badge_id]}));
  return respond({badges,tickets:badges.reduce((n,b)=>n+b.tickets,0)});
 }
 if(method==="POST"&&action==="midway_unlock"){
  const b=await bodyJson(request);
  const badge=String(b.badge||"");
  if(!Object.hasOwn(midwayBadges,badge))return bad("Unknown Midway discovery.");
  const result=await db(env).prepare("INSERT OR IGNORE INTO midway_discoveries(user_id,badge_id) VALUES(?,?)")
    .bind(me.id,badge).run();
  return respond({ok:true,awarded:!!result.meta?.changes,tickets:midwayBadges[badge]});
 }
 if(action==="midway_show_admin"||action==="midway_show_save"){
  if(!isAdmin)return bad("Administrator access required.",403);
  if(method==="GET"&&action==="midway_show_admin"){
   const show=await db(env).prepare("SELECT title,artist,youtube_url,start_at,end_at,enabled FROM midway_live_show WHERE id=1").first();
   return respond({show:show||null});
  }
  if(method==="POST"&&action==="midway_show_save"){
   const b=await bodyJson(request);
   const title=String(b.title||"").trim(),artist=String(b.artist||"").trim();
   const link=String(b.url||"").trim(),start=String(b.start||""),end=String(b.end||"");
   const enabled=b.enabled===true;
   if(title.length>120||artist.length>80||link.length>250)return bad("Show details are too long.");
   if(enabled){
    if(!title||!artist||!link)return bad("Supply the show title, artist, and YouTube link.");
    let u;try{u=new URL(link);}catch{return bad("Use a valid YouTube link.");}
    if(u.protocol!=="https:"||!["youtube.com","www.youtube.com","youtu.be"].includes(u.hostname))
      return bad("Only official YouTube video or live links are supported.");
    const videoId=u.hostname==="youtu.be"?u.pathname.slice(1):
      u.pathname==="/watch"?u.searchParams.get("v"):
      u.pathname.match(/^\/(?:live|shorts)\/([A-Za-z0-9_-]{11})(?:\/|$)/)?.[1];
    if(!/^[A-Za-z0-9_-]{11}$/.test(videoId||""))return bad("Enter a valid YouTube video or live-show link.");
    if(!/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/.test(start)
      ||!/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/.test(end))return bad("Use valid UTC show times.");
    const from=Date.parse(start),to=Date.parse(end);
    if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to||to<Date.now()||to-from>86400000*3)
      return bad("The scheduled show must end in the future, after its start, within 72 hours.");
   }
   await db(env).prepare(`UPDATE midway_live_show SET title=?,artist=?,youtube_url=?,start_at=?,end_at=?,enabled=?,updated_at=datetime('now') WHERE id=1`)
     .bind(title,artist,link,start,end,enabled?1:0).run();
   await db(env).prepare("INSERT INTO community_moderation_audit(actor_id,action,target_id,note) VALUES(?,?,?,?)")
     .bind(me.id,enabled?"midway_show_publish":"midway_show_disable",1,title.slice(0,120)).run();
   return respond({ok:true});
  }
  return bad("Unknown method.",405);
 }

 // Applications contain optional private contact details, so only admins can read them.
 if(action.startsWith("artist_admin_")){
   if(!isAdmin)return bad("Administrator access required.",403);
   if(method==="GET"&&action==="artist_admin_list"){
     const state=String(url.searchParams.get("state")||"pending");
     if(!["pending","approved","declined","all"].includes(state))return bad("Unknown filter.");
     const query=state==="all"
       ?"SELECT id,artist_name,channel_url,videos_json,description,contact_email,status,notification_status,created_at FROM artist_requests ORDER BY id DESC LIMIT 150"
       :"SELECT id,artist_name,channel_url,videos_json,description,contact_email,status,notification_status,created_at FROM artist_requests WHERE status=? ORDER BY id DESC LIMIT 150";
     const result=state==="all"?await db(env).prepare(query).all():await db(env).prepare(query).bind(state).all();
     const artists=(result.results||[]).map(x=>{
       let videos=[];try{videos=JSON.parse(x.videos_json);}catch{}
       return {id:x.id,name:x.artist_name,channel:x.channel_url,videos:Array.isArray(videos)?videos:[],
         description:x.description,email:x.contact_email,status:x.status,notification:x.notification_status,created:x.created_at};
     });
     return respond({artists});
   }
   if(method==="POST"&&action==="artist_admin_update"){
     const b=await bodyJson(request);
     const id=Number(b.id),state=String(b.status||"");
     if(!Number.isSafeInteger(id)||id<1||!["approved","declined","pending"].includes(state))
       return bad("Invalid artist request or status.");
     const existing=await db(env).prepare("SELECT id,status,artist_name FROM artist_requests WHERE id=?").bind(id).first();
     if(!existing)return bad("Artist application not found.",404);
     if(state===existing.status)return respond({ok:true,status:state,unchanged:true});
     // D1 source of truth for approved Big Top artists. Public route reads only approved records.
     await db(env).prepare("UPDATE artist_requests SET status=? WHERE id=?").bind(state,id).run();
     const note=String(b.reason||"").trim().slice(0,240);
     await db(env).prepare("INSERT INTO community_moderation_audit(actor_id,action,target_id,note) VALUES(?,?,?,?)")
       .bind(me.id,"artist_"+state,id,note).run();
     return respond({ok:true,status:state});
   }
   return bad("Unknown artist management action.",404);
 }
 if(action.startsWith("mod_")){
   if(!isStaff)return bad("Moderator access required.",403);
   if(method==="GET"&&action==="mod_overview"){
     const [reports,members,active,messages]=await Promise.all([
       db(env).prepare("SELECT count(*) AS n FROM community_reports r JOIN community_messages m ON m.id=r.message_id WHERE m.is_removed=0").first(),
       db(env).prepare("SELECT count(*) AS n FROM community_users WHERE is_disabled=0").first(),
       db(env).prepare("SELECT count(*) AS n FROM community_users WHERE muted_until>datetime('now') AND is_disabled=0").first(),
       db(env).prepare("SELECT count(*) AS n FROM community_messages WHERE is_removed=0").first()
     ]);
     return respond({overview:{reports:reports?.n||0,members:members?.n||0,muted:active?.n||0,messages:messages?.n||0},role:me.role});
   }
   if(method==="GET"&&action==="mod_reports"){
     const rows=await db(env).prepare(`SELECT m.id AS message_id,m.body,m.created_at,m.is_removed,u.handle,u.display_name,u.role AS author_role,u.id AS user_id,
       count(r.reporter_id) AS reports,max(r.created_at) AS latest_report
       FROM community_reports r JOIN community_messages m ON m.id=r.message_id
       JOIN community_users u ON u.id=m.user_id WHERE m.is_removed=0
       GROUP BY m.id ORDER BY latest_report DESC LIMIT 100`).all();
     return respond({reports:rows.results||[]});
   }
   if(method==="GET"&&action==="mod_messages"){
     const rows=await db(env).prepare(`SELECT m.id,m.body,m.created_at,m.is_removed,u.id AS user_id,u.display_name,u.handle,u.role AS author_role
       FROM community_messages m JOIN community_users u ON u.id=m.user_id
       ORDER BY m.id DESC LIMIT 100`).all();
     return respond({messages:rows.results||[]});
   }
   if(method==="GET"&&action==="mod_users"){
     const q=String(url.searchParams.get("q")||"").trim().toLowerCase();
     if(q.length>50)return bad("Search is too long.");
     const rows=await db(env).prepare(`SELECT id,handle,display_name,role,is_disabled,muted_until,created_at
       FROM community_users WHERE (?='' OR handle LIKE ? OR display_name LIKE ?) ORDER BY id DESC LIMIT 80`)
       .bind(q,"%"+q+"%","%"+q+"%").all();
     return respond({users:rows.results||[]});
   }
   if(method==="GET"&&action==="mod_audit"){
     const rows=await db(env).prepare(`SELECT a.id,a.action,a.target_id,a.note,a.created_at,u.handle AS actor
       FROM community_moderation_audit a JOIN community_users u ON u.id=a.actor_id
       ORDER BY a.id DESC LIMIT 80`).all();
     return respond({events:rows.results||[]});
   }
   if(method==="GET"&&action==="mod_song_comments"){
     const rows=await db(env).prepare(`SELECT c.id,c.song_id,c.body,c.created_at,c.is_removed,u.handle,u.display_name,u.role AS author_role,
       (SELECT count(*) FROM song_comment_reports r WHERE r.comment_id=c.id) AS reports
       FROM song_comments c JOIN community_users u ON u.id=c.user_id
       ORDER BY CASE WHEN c.is_removed=0 AND EXISTS(SELECT 1 FROM song_comment_reports r WHERE r.comment_id=c.id) THEN 0 ELSE 1 END,
       c.id DESC LIMIT 100`).all();
     return respond({comments:rows.results||[]});
   }
   if(method!=="POST")return bad("Unknown moderation action.",404);
   const b=await bodyJson(request);
   const note=String(b.reason||"").trim().slice(0,240);
   const audit=async(kind,id)=>db(env).prepare(
     "INSERT INTO community_moderation_audit(actor_id,action,target_id,note) VALUES(?,?,?,?)"
   ).bind(me.id,kind,id,note).run();
   const id=Number(b.id);
   if(!Number.isSafeInteger(id)||id<1)return bad("Select a valid record.");
   if(["mod_song_remove","mod_song_restore","mod_song_dismiss"].includes(action)){
     const comment=await db(env).prepare(`SELECT c.id,u.role FROM song_comments c
       JOIN community_users u ON u.id=c.user_id WHERE c.id=?`).bind(id).first();
     if(!comment)return bad("Song comment not found.",404);
     if(!isAdmin&&comment.role!=="member")return bad("Moderators cannot change staff comments.",403);
     if(action==="mod_song_restore"&&!isAdmin)return bad("Only administrators may restore removed comments.",403);
     if(action==="mod_song_remove"){
       await db(env).prepare("UPDATE song_comments SET is_removed=1 WHERE id=?").bind(id).run();
       await db(env).prepare("DELETE FROM song_comment_reports WHERE comment_id=?").bind(id).run();
     }else if(action==="mod_song_restore"){
       await db(env).prepare("UPDATE song_comments SET is_removed=0 WHERE id=?").bind(id).run();
     }else{
       await db(env).prepare("DELETE FROM song_comment_reports WHERE comment_id=?").bind(id).run();
     }
     await audit(action,id);return respond({ok:true});
   }
   if(action==="mod_remove"||action==="mod_restore"||action==="mod_resolve"){
     const msg=await db(env).prepare(`SELECT m.id,m.user_id,u.role FROM community_messages m
       JOIN community_users u ON u.id=m.user_id WHERE m.id=?`).bind(id).first();
     if(!msg)return bad("Message not found.",404);
     if(msg.role==="admin"&&!isAdmin)return bad("Moderators cannot change owner messages.",403);
     if(msg.role==="moderator"&&!isAdmin)return bad("Moderators cannot change other staff messages.",403);
     if(action==="mod_remove"){
       await db(env).prepare("UPDATE community_messages SET is_removed=1 WHERE id=?").bind(id).run();
       await db(env).prepare("DELETE FROM community_reports WHERE message_id=?").bind(id).run();
     }else if(action==="mod_restore"){
       if(!isAdmin)return bad("Only administrators can restore deleted messages.",403);
       await db(env).prepare("UPDATE community_messages SET is_removed=0 WHERE id=?").bind(id).run();
     }else{
       await db(env).prepare("DELETE FROM community_reports WHERE message_id=?").bind(id).run();
     }
     await audit(action,id);return respond({ok:true});
   }
   const target=await db(env).prepare(
     "SELECT id,handle,role,is_disabled,muted_until FROM community_users WHERE id=?"
   ).bind(id).first();
   if(!target)return bad("Member not found.",404);
   if(target.id===me.id)return bad("You cannot moderate your own account.",403);
   if(target.role==="admin")return bad("Administrator accounts are protected; manage them directly in Cloudflare.",403);
   if(!isAdmin&&target.role!=="member")return bad("Only administrators may manage staff.",403);
   if(action==="mod_mute"){
     const hours=Number(b.hours);
     if(![1,6,24,72,168].includes(hours))return bad("Choose a supported mute duration.");
     await db(env).prepare("UPDATE community_users SET muted_until=datetime('now',?) WHERE id=?")
       .bind("+"+hours+" hours",id).run();
   }else if(action==="mod_unmute"){
     await db(env).prepare("UPDATE community_users SET muted_until=NULL WHERE id=?").bind(id).run();
   }else if(action==="mod_disable"){
     await db(env).prepare("UPDATE community_users SET is_disabled=1 WHERE id=?").bind(id).run();
     await db(env).prepare("DELETE FROM community_sessions WHERE user_id=?").bind(id).run();
   }else if(action==="mod_enable"){
     await db(env).prepare("UPDATE community_users SET is_disabled=0 WHERE id=?").bind(id).run();
   }else if(action==="mod_role"){
     if(!isAdmin)return bad("Only administrators can appoint moderators.",403);
     const role=String(b.role||"");
     if(!["moderator","member"].includes(role))return bad("Only member and moderator roles can be assigned here.");
     if(target.role==="admin")return bad("An administrator's role cannot be changed in this panel.",403);
     await db(env).prepare("UPDATE community_users SET role=? WHERE id=?").bind(role,id).run();
     await db(env).prepare("DELETE FROM community_sessions WHERE user_id=?").bind(id).run();
   }else return bad("Unknown moderation action.",404);
   await audit(action+(action==="mod_mute"?"_"+b.hours+"h":action==="mod_role"?"_"+b.role:""),id);
   return respond({ok:true});
 }

 if(method==="GET"&&action==="messages"){
   const after=Math.max(0,Math.min(2147483647,Number(url.searchParams.get("after")||0)||0));
   const rows=await db(env).prepare(`SELECT m.id,m.body,m.created_at,u.display_name,u.handle,u.role
      FROM community_messages m JOIN community_users u ON u.id=m.user_id
      WHERE m.id>? AND m.is_removed=0 AND u.is_disabled=0 ORDER BY m.id DESC LIMIT 60`).bind(after).all();
   return respond({messages:(rows.results||[]).reverse().map(x=>({id:x.id,text:x.body,at:x.created_at,name:x.display_name,handle:x.handle,role:x.role}))});
 }
 if(method==="POST"&&action==="send"){
   const b=await bodyJson(request);const msg=String(b.text||"").trim();
   if(msg.length<1||msg.length>400||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(msg))return bad("Messages must be 1–400 characters.");
   if(me.muted_until&&me.muted_until>timestamp())return bad("Your chat access is temporarily restricted.",403);
   const row=await db(env).prepare("SELECT created_at FROM community_messages WHERE user_id=? ORDER BY id DESC LIMIT 1").bind(me.id).first();
   if(row&&Date.parse(row.created_at.replace(" ","T")+"Z")>Date.now()-6000)return bad("One message every six seconds, please.",429);
   const count=await db(env).prepare("SELECT COUNT(*) AS n FROM community_messages WHERE user_id=? AND created_at>=datetime('now','-1 minute')").bind(me.id).first();
   if(count?.n>=7)return bad("You've reached the chat limit. Try again shortly.",429);
   const result=await db(env).prepare("INSERT INTO community_messages(user_id,body) VALUES(?,?)").bind(me.id,msg).run();
   return respond({ok:true,id:result.meta.last_row_id},201);
 }
 if(method==="POST"&&action==="report"){
   const b=await bodyJson(request),id=Number(b.messageId);
   if(!Number.isSafeInteger(id)||id<1)return bad("Invalid message.");
   const existing=await db(env).prepare("SELECT id FROM community_messages WHERE id=?").bind(id).first();if(!existing)return bad("Message not found.",404);
   await db(env).prepare("INSERT OR IGNORE INTO community_reports(message_id,reporter_id) VALUES(?,?)").bind(id,me.id).run();
   return respond({ok:true,message:"Report sent for moderation."});
 }
 return bad("Unknown endpoint.",404);
 }catch(error){console.error("community API failure",action,error?.name||"unknown");return bad("The Midway could not complete that request.",503)}
}
