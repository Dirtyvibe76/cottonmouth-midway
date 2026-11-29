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
const derive=async(password,salt)=>{
 const material=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);
 return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:enc.encode(salt),iterations:210000},material,256));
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
 if(method==="GET"&&action==="probe"){
  const checks={};
  try{checks.hash=!!(await sha("probe"))}catch(e){checks.hashError=String(e?.name||"fail")}
  try{checks.users=!!(await db(env).prepare("SELECT count(*) AS n FROM community_users").first())}catch(e){checks.usersError=String(e?.name||"fail")}
  try{checks.attempts=await recent(env,"probe","login-fail",30)>=0}catch(e){checks.attemptsError=String(e?.name||"fail")}
  try{checks.derive=!!(await derive("probe","0".repeat(64)))}catch(e){checks.deriveError=String(e?.name||"fail")}
  return respond(checks);
 }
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
   const salt=random();const hash=await derive(pass,salt);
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
   const digest=await derive(password,salt);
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
