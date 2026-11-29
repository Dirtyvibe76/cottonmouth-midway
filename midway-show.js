(()=>{"use strict";
const $=id=>document.getElementById(id);
const status=$("midwayShowStatus"),title=$("midwayShowTitle"),artist=$("midwayShowArtist"),
 countdown=$("midwayShowCountdown"),watch=$("midwayWatchHere"),link=$("midwayShowYouTube"),frame=$("midwayShowVideo");
if(!status)return;
let event=null,interval=null;
const format=date=>new Date(date).toLocaleString(undefined,{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
const duration=ms=>{let m=Math.ceil(ms/60000),d=Math.floor(m/1440),h=Math.floor(m%1440/60);return (d?d+" days ":"")+(h?h+" hr ":"")+(m%60)+" min"};
function update(){
 if(!event)return;const now=Date.now(),from=Date.parse(event.start),to=Date.parse(event.end);
 if(now>=to){status.textContent="The curtain has closed. The next act will be announced here.";countdown.textContent="";watch.hidden=true;return}
 const live=now>=from;
 status.textContent=live?"🔴 LIVE NOW — THE SHOW IS ON!":"🎟 NEXT PERFORMANCE · "+format(event.start);
 countdown.textContent=live?"Under the Big Top until "+format(event.end):"Showtime in "+duration(from-now);
 watch.hidden=false;watch.textContent=live?"▶ WATCH LIVE HERE":"▶ PREVIEW THE SHOW HERE";
}
function videoId(url){
 try{const u=new URL(url);if(u.hostname==="youtu.be")return /^[\w-]{11}$/.test(u.pathname.slice(1))?u.pathname.slice(1):null;
  if(!["youtube.com","www.youtube.com"].includes(u.hostname))return null;
  const id=u.pathname==="/watch"?u.searchParams.get("v"):u.pathname.match(/^\/(?:live|shorts)\/([\w-]{11})/)?.[1];
  return /^[\w-]{11}$/.test(id||"")?id:null;
 }catch{return null}
}
watch.addEventListener("click",()=>{
 const id=videoId(event?.url);if(!id)return;
 const iframe=document.createElement("iframe");iframe.title="Big Top live performance";
 iframe.src="https://www.youtube-nocookie.com/embed/"+id+"?rel=0";
 iframe.allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share";
 iframe.allowFullscreen=true;iframe.loading="lazy";
 frame.replaceChildren(iframe);frame.hidden=false;
 frame.scrollIntoView({behavior:"smooth",block:"center"});
});
async function load(){
 try{
  const r=await fetch("/api/midway-show",{cache:"no-store"});
  if(!r.ok)throw Error("Unavailable");
  const data=await r.json();event=data.show||null;
  if(!event){status.textContent="No live premiere is scheduled yet. Keep your eyes on the marquee.";title.textContent="THE SPOTLIGHT IS WAITING";return}
  title.textContent=event.title;artist.textContent="Featuring "+event.artist;
  link.href=event.url;link.hidden=false;update();
  if(interval)clearInterval(interval);interval=setInterval(update,30000);
 }catch{status.textContent="The show schedule is temporarily unavailable."}
}
load();
})();