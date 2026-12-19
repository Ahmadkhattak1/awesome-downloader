(function(root){
  // Instagram and Facebook play video through Media Source Extensions. The page
  // fetches each DASH track in byte slices whose URLs carry bytestart/byteend.
  // Saving one observed slice gives a short or unplayable file, and the video
  // track has no audio. The signed URL without the slice parameters returns the
  // whole track, and the efg parameter says which track and asset it belongs to.
  const HOST=/(^|\.)(fbcdn\.net|cdninstagram\.com)$/i;
  function decodeEfg(value) {
    if(typeof value!=='string'||!value||value.length>4096)return null;
    try {
      const base64=value.replace(/-/g,'+').replace(/_/g,'/');
      const text=typeof atob==='function'?atob(base64.padEnd(Math.ceil(base64.length/4)*4,'=')):Buffer.from(base64,'base64').toString('binary');
      const data=JSON.parse(text);
      return data&&typeof data==='object'?data:null;
    } catch { return null; }
  }
  function fbcdnTrack(value) {
    let u;try{u=new URL(value);}catch{return null;}
    if(!/^https:$/.test(u.protocol)||!HOST.test(u.hostname))return null;
    const sliced=u.searchParams.has('bytestart')||u.searchParams.has('byteend');
    u.searchParams.delete('bytestart');u.searchParams.delete('byteend');
    const efg=decodeEfg(u.searchParams.get('efg'));
    const tag=String(efg?.vencode_tag||'').slice(0,200);
    const kind=/audio/i.test(tag)?'audio':/video|dash|vp9|avc|h264|baseline|main|high/i.test(tag)?'video':'';
    const asset=efg?.xpv_asset_id??efg?.video_id??efg?.asset_id;
    const height=/(?:^|[^\d])(\d{3,4})p(?:[^\d]|$)/i.exec(tag)?.[1];
    const duration=Number(efg?.duration_s);
    const bitrate=Number(efg?.bitrate);
    return {url:u.href,sliced,kind,
      assetId:asset===undefined||asset===null?'':String(asset).slice(0,40),
      quality:height?`${height}p`:'',
      duration:Number.isFinite(duration)&&duration>0?duration:0,
      bitrate:Number.isSafeInteger(bitrate)&&bitrate>0?bitrate:0};
  }
  root.fbcdnTrack=fbcdnTrack;
  if(typeof module!=='undefined')module.exports={fbcdnTrack,decodeEfg};
})(globalThis);
