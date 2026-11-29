// Cloudflare Pages Function — public song comment reading, member-only posting/reporting.
// Uses existing Midway member sessions. Never returns private account information.
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const deny=(message,status=400)=>reply({error:message},status);
const known=new Set(["carnival-of-chaos","clown-shoes-chaos","under-the-big-top","life-of-a-juggalo","family-dont-fold","carnival-bloodline","laughing-at-the-world","the-carnival-in-my-head","one-more-ride","two-voices-one-smile","after-the-tents-fold","open-the-gates","funhouse-breathing","midway-after-dark","midway-of-marvels","dirt-familiar","midway-riot","family-in-the-fog","funhouse-mirror","everythings-fine","6-feet-down","a-midway-sermon","arrival","autopsy-of-language","back-door-bounce","clowns-creepin","every-day","family-at-the-gate","funhouse-frequency","midway-down-under","midway-night-ride","midway-pressure","midway-theory","only-at-the-gathering","resurrection-protocol","rise-of-the-midway","step-right-up","tent-of-teeth","the-confrontation","the-floor-swung-first","the-lights-don-t-shut-off","the-midway-owes-me-blood","the-smile-i-lost","the-trial","welcome-home"]);
const hex=a=>Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,"0")).join("");
const hash=async s=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const member=async(request,env)=>{
 const token=(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("midway_session="))?.slice(15)||"";
 if(!/^[0-9a-f]{64}$/.test(token))return null;
 return env.ARTIST_REQUESTS_DB.prepare(
   "SELECT u.id,u.handle,u.display_name,u.role,u.muted_until FROM community_sessions s JOIN community_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now') AND u.is_disabled=0"
 ).bind(await hash(token)).first();
};
export async function onRequest({request,env}){
 if(!env.ARTIST_REQUESTS_DB)return deny("Comments are unavailable.",503);
 const url=new URL(request.url),method=request.method,action=url.searchParams.get("action")||"list";
 if(method!=="GET"&&method!=="POST")return deny("Method not allowed.",405);
 if(method==="POST"){
  if(request.headers.get("origin")!==url.origin)return deny("Invalid origin.",403);
  const source=request.headers.get("sec-fetch-site");
  if(source&&!["same-origin","none"].includes(source))return deny("Invalid request source.",403);
 }
 try{
 if(method==="GET"&&action==="list"){
  const song=String(url.searchParams.get("song")||"");
  if(!known.has(song))return deny("Select a song from the Music Tent.");
  const after=Number(url.searchParams.get("before")||0);
  if(!Number.isSafeInteger(after)||after<0)return deny("Invalid pagination cursor.");
  const where=after?"AND c.id<?":"";
  const statement=`SELECT c.id,c.body,c.created_at,u.handle,u.display_name,u.role
   FROM song_comments c JOIN community_users u ON u.id=c.user_id
   WHERE c.song_id=? AND c.is_removed=0 AND u.is_disabled=0 ${where}
   ORDER BY c.id DESC LIMIT 30`;
  const q=env.ARTIST_REQUESTS_DB.prepare(statement);
  const result=after?await q.bind(song,after).all():await q.bind(song).all();
  const rows=result.results||[];
  return reply({comments:rows.map(r=>({id:r.id,text:r.body,at:r.created_at,handle:r.handle,name:r.display_name,role:r.role})),
    next:rows.length===30?rows[rows.length-1].id:null});
 }
 if(method!=="POST")return deny("Method not allowed.",405);
 if(!request.headers.get("content-type")?.startsWith("application/json"))return deny("JSON required.",415);
 const raw=await request.text();if(raw.length>1500)return deny("Request too large.",413);
 let b;try{b=JSON.parse(raw)}catch{return deny("Invalid request.",400)}
 if(!b||typeof b!=="object"||Array.isArray(b))return deny("Invalid request.");
 const user=await member(request,env);if(!user)return deny("Sign in to your Midway account first.",401);
 if(action==="post"){
  const song=String(b.song||"");if(!known.has(song))return deny("Unknown song.");
  if(user.muted_until&&user.muted_until>new Date().toISOString().replace("T"," ").slice(0,19))return deny("Your account is muted.",403);
  const text=typeof b.text==="string"?b.text.trim():"";
  if(text.length<1||text.length>500||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))return deny("Comments must be 1–500 characters.");
  const recent=await env.ARTIST_REQUESTS_DB.prepare(
    "SELECT created_at FROM song_comments WHERE user_id=? ORDER BY id DESC LIMIT 1").bind(user.id).first();
  if(recent&&Date.parse(recent.created_at.replace(" ","T")+"Z")>Date.now()-20000)
    return deny("Please wait 20 seconds between comments.",429);
  const count=await env.ARTIST_REQUESTS_DB.prepare(
    "SELECT COUNT(*) AS n FROM song_comments WHERE user_id=? AND created_at>=datetime('now','-1 hour')").bind(user.id).first();
  if(count?.n>=12)return deny("You've reached the hourly comment limit.",429);
  const created=await env.ARTIST_REQUESTS_DB.prepare(
    "INSERT INTO song_comments(song_id,user_id,body) VALUES(?,?,?)").bind(song,user.id,text).run();
  return reply({ok:true,id:created.meta?.last_row_id},201);
 }
 if(action==="report"){
  const id=Number(b.id);if(!Number.isSafeInteger(id)||id<1)return deny("Invalid comment.");
  const target=await env.ARTIST_REQUESTS_DB.prepare("SELECT id FROM song_comments WHERE id=? AND is_removed=0").bind(id).first();
  if(!target)return deny("Comment unavailable.",404);
  await env.ARTIST_REQUESTS_DB.prepare("INSERT OR IGNORE INTO song_comment_reports(comment_id,reporter_id) VALUES(?,?)").bind(id,user.id).run();
  return reply({ok:true,message:"Report sent to the Midway moderators."});
 }
 return deny("Unknown action.",404);
 }catch(e){console.error("Song comments API",action,e?.name||"failure");return deny("The comment booth is temporarily unavailable.",503)}
}
