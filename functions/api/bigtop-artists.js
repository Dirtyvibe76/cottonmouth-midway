// Public read-only projection of administrator-approved guest artists.
// Never reveal applicant contact email, abuse rate hashes or private application notes.
export async function onRequestGet({env}){
 const headers={"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=30","x-content-type-options":"nosniff"};
 if(!env.ARTIST_REQUESTS_DB)return new Response(JSON.stringify({artists:[]}),{headers});
 try{
  const result=await env.ARTIST_REQUESTS_DB.prepare(
    "SELECT id,artist_name,channel_url,description,videos_json FROM artist_requests WHERE status='approved' ORDER BY id ASC LIMIT 100"
  ).all();
  const artists=(result.results||[]).flatMap(item=>{
    let urls;
    try{urls=JSON.parse(item.videos_json);}catch{return []}
    if(!Array.isArray(urls))return [];
    const videos=urls.slice(0,3).filter(x=>typeof x==="string"&&/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/.test(x))
      .map((url,index)=>({title:"Featured performance "+(index+1),url}));
    if(!videos.length)return [];
    const channel=String(item.channel_url||"");
    if(!/^https:\/\/(?:www\.)?youtube\.com\/(?:@[^/?#]+|channel\/[A-Za-z0-9_-]+|c\/[A-Za-z0-9_-]+|user\/[A-Za-z0-9_-]+)\/?$/.test(channel))return [];
    return [{name:String(item.artist_name||"").slice(0,80),description:String(item.description||"").slice(0,450),channel,videos}];
  });
  return new Response(JSON.stringify({artists}),{headers});
 }catch{
  return new Response(JSON.stringify({artists:[]}),{status:503,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
 }
}
