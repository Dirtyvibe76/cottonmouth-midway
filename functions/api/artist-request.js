// Cloudflare Pages Function: private, login-free Big Top artist applications.
// Requires D1 binding ARTIST_REQUESTS_DB and a RATE_LIMIT_SECRET text secret.
const json=(payload,status=200)=>new Response(JSON.stringify(payload),{
  status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}
});
const channel=value=>{
  try{
    const u=new URL(value);
    if(u.protocol!=="https:"||!["youtube.com","www.youtube.com","m.youtube.com"].includes(u.hostname.toLowerCase()))return null;
    if(!/^\/(?:@[^/?#]+|channel\/[A-Za-z0-9_-]+|c\/[A-Za-z0-9_-]+|user\/[A-Za-z0-9_-]+)\/?$/.test(u.pathname))return null;
    return u.origin+u.pathname;
  }catch{return null}
};
const video=value=>{
  try{
    const u=new URL(value),h=u.hostname.toLowerCase();
    if(u.protocol!=="https:")return null;
    let id="";
    if(["youtu.be","www.youtu.be"].includes(h))id=u.pathname.split("/")[1];
    else if(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com"].includes(h)){
      if(u.pathname==="/watch")id=u.searchParams.get("v")||"";
      else if(/^\/(shorts|live)\//.test(u.pathname))id=u.pathname.split("/")[2];
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id)?"https://www.youtube.com/watch?v="+id:null;
  }catch{return null}
};
const ready=async env=>{
  if(!env.ARTIST_REQUESTS_DB || !env.RATE_LIMIT_SECRET)return false;
  try{await env.ARTIST_REQUESTS_DB.prepare("SELECT id FROM artist_requests LIMIT 1").first();return true}
  catch{return false}
};
export async function onRequestGet({env}){
  return json({ready:await ready(env)});
}
export async function onRequestPost({request,env}){
  if(!await ready(env))return json({error:"Applications aren't available right now. Please try again later."},503);
  const origin=request.headers.get("origin");
  if(origin && origin!==new URL(request.url).origin)return json({error:"Invalid request origin."},403);
  const fetchSite=request.headers.get("sec-fetch-site");
  if(fetchSite && !["same-origin","none"].includes(fetchSite))return json({error:"Invalid request source."},403);
  if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return json({error:"Expected a JSON application."},415);
  if(Number(request.headers.get("content-length")||0)>6000)
    return json({error:"Application too large."},413);
  let body;
  try{
    const raw=await request.text();
    if(raw.length>6000)return json({error:"Application too large."},413);
    body=JSON.parse(raw);
  }catch{return json({error:"Invalid application."},400)}
  if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid application."},400);
  // Honeypot: legitimate browsers keep this visually hidden field empty.
  if(body.website)return json({ok:true});
  const name=typeof body.name==="string"?body.name.trim():"";
  const description=typeof body.description==="string"?body.description.trim():"";
  const email=typeof body.email==="string"?body.email.trim():"";
  const source=typeof body.channel==="string"?channel(body.channel.trim()):null;
  const tracks=Array.isArray(body.videos)?body.videos.map(v=>typeof v==="string"?video(v.trim()):null):[];
  if(name.length<2||name.length>80||description.length>450||email.length>180||
     (email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||
     !source||tracks.length<1||tracks.length>3||tracks.some(v=>!v)||
     body.permission!==true)
    return json({error:"Please check the artist name, YouTube links, and permission box."},400);
  const userIp=request.headers.get("cf-connecting-ip")||"unknown";
  const secret=String(env.RATE_LIMIT_SECRET);
  const data=new TextEncoder().encode(secret+"|"+userIp);
  const digest=await crypto.subtle.digest("SHA-256",data);
  const rateKey=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
  try{
    const prior=await env.ARTIST_REQUESTS_DB.prepare(
      "SELECT count(*) AS count FROM artist_requests WHERE rate_key=? AND created_at>=datetime('now','-1 hour')"
    ).bind(rateKey).first();
    if((prior?.count||0)>=3)return json({error:"Too many requests from this connection. Please try again later."},429);
    await env.ARTIST_REQUESTS_DB.prepare(
      "INSERT INTO artist_requests (artist_name, channel_url, videos_json, description, contact_email, rate_key, status) VALUES (?,?,?,?,?,?,'pending')"
    ).bind(name,source,JSON.stringify([...new Set(tracks)]),description,email||null,rateKey).run();
    return json({ok:true,message:"Your request has reached the Big Top. Cottonmouth will review it before any music is featured."},201);
  }catch{
    return json({error:"The request could not be saved. Please try again later."},503);
  }
}
