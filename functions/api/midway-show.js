// Public live marquee. Cloudflare D1 stores the administrator's schedule.
// Only enabled, time-valid entries are shown. No guessed show dates.
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
export async function onRequestGet({env}){
 if(!env.ARTIST_REQUESTS_DB)return new Response(JSON.stringify({show:null}),{headers});
 try{
  const row=await env.ARTIST_REQUESTS_DB.prepare(
   "SELECT title,artist,youtube_url,start_at,end_at,enabled FROM midway_live_show WHERE id=1"
  ).first();
  if(!row||!row.enabled||!row.start_at||!row.end_at)return new Response(JSON.stringify({show:null}),{headers});
  if(Date.parse(row.end_at)<=Date.now())return new Response(JSON.stringify({show:null}),{headers});
  return new Response(JSON.stringify({show:{title:row.title,artist:row.artist,url:row.youtube_url,start:row.start_at,end:row.end_at}}),{headers});
 }catch{return new Response(JSON.stringify({show:null}),{status:503,headers})}
}
