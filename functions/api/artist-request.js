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
  if(!env.ARTIST_REQUESTS_DB || !env.RATE_LIMIT_SECRET || !env.CLOUDFLARE_EMAIL_TOKEN || !env.BIGTOP_NOTIFY_TO || !env.BIGTOP_NOTIFY_FROM)return false;
  try{await env.ARTIST_REQUESTS_DB.prepare("SELECT id, notification_status FROM artist_requests LIMIT 1").first();return true}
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
    const saved=await env.ARTIST_REQUESTS_DB.prepare(
      "INSERT INTO artist_requests (artist_name, channel_url, videos_json, description, contact_email, rate_key, status, notification_status) VALUES (?,?,?,?,?,?,'pending','pending')"
    ).bind(name,source,JSON.stringify([...new Set(tracks)]),description,email||null,rateKey).run();
    const requestId=saved.meta?.last_row_id;
    // Alert the site owner after storage succeeds. Never expose the destination
    // address to visitors or auto-publish their submissions.
    const notice=[
      "New Big Top guest artist application",
      "",
      "Request ID: "+requestId,
      "Artist: "+name,
      "YouTube channel: "+source,
      "Videos:",
      ...tracks.map((v,i)=>(i+1)+". "+v),
      "",
      "About the artist:",
      description||"(Not supplied)",
      "",
      "Reply email (optional): "+(email||"(Not supplied)"),
      "",
      "Review status: PENDING",
      "Review privately in the Cloudflare D1 artist_requests table.",
      "Do not feature an artist before you approve their submission."
    ].join("\n");
    let notificationStatus="sent";
    try{
      const response=await fetch("https://api.cloudflare.com/client/v4/accounts/bcf10bec02c63f13c4d058ca802504d1/email/sending/send",{
        method:"POST",
        headers:{
          "Authorization":"Bearer "+env.CLOUDFLARE_EMAIL_TOKEN,
          "Content-Type":"application/json"
        },
        body:JSON.stringify({
          to:env.BIGTOP_NOTIFY_TO,
          from:env.BIGTOP_NOTIFY_FROM,
          subject:"[Midway Big Top] New artist request: "+name,
          text:notice
        })
      });
      const result=await response.json().catch(()=>null);
      if(!response.ok||!result?.success||result?.result?.suppressed_recipients?.length||result?.result?.permanent_bounces?.length)
        throw new Error("Cloudflare Email Sending rejected the message");
    }catch(e){
      notificationStatus="failed";
      console.error("Big Top email notification failed for request",requestId,e?.code||"send_error");
    }
    try{
      await env.ARTIST_REQUESTS_DB.prepare(
        "UPDATE artist_requests SET notification_status=? WHERE id=?"
      ).bind(notificationStatus,requestId).run();
    }catch(e){console.error("Could not update notification status",requestId);}
    // An email outage cannot erase a valid application already saved in D1.
    return json({ok:true,message:"Your request has reached the Big Top. Cottonmouth will review it before any music is featured."},201);
  }catch{
    return json({error:"The request could not be saved. Please try again later."},503);
  }
}
