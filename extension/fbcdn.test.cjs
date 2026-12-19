const test=require('node:test'),assert=require('node:assert/strict');
const {fbcdnTrack}=require('./fbcdn.js');
const {mediaChoices}=require('./media-choices.js');
const efg=data=>encodeURIComponent(Buffer.from(JSON.stringify(data)).toString('base64'));
const ig=(name,data,slice='&bytestart=0&byteend=999')=>`https://scontent-lhr8-1.cdninstagram.com/o1/v/t16/f2/m86/${name}.mp4?efg=${efg(data)}&_nc_ht=x&oh=sig&oe=ABC${slice}`;

test('Instagram byte slices become the whole signed track with its asset and kind',()=>{
  const first=fbcdnTrack(ig('AQv',{vencode_tag:'ig-xpvds.clips.c2-C3.dash_baseline_1_v1_720p_video',xpv_asset_id:42,duration_s:15}));
  const later=fbcdnTrack(ig('AQv',{vencode_tag:'ig-xpvds.clips.c2-C3.dash_baseline_1_v1_720p_video',xpv_asset_id:42,duration_s:15},'&bytestart=1000&byteend=99999'));
  assert.equal(first.url,later.url);
  assert.equal(first.sliced,true);
  assert.doesNotMatch(first.url,/bytestart|byteend/);
  assert.match(first.url,/oh=sig&oe=ABC/);
  assert.equal(first.kind,'video');assert.equal(first.assetId,'42');assert.equal(first.quality,'720p');assert.equal(first.duration,15);
  assert.equal(fbcdnTrack(ig('AQa',{vencode_tag:'ig-xpvds.clips.c2-C3.dash_ln_heaac_vbr3_audio',xpv_asset_id:42})).kind,'audio');
});

test('only Instagram and Facebook CDN hosts are rewritten',()=>{
  assert.equal(fbcdnTrack('https://video.twimg.com/a.mp4?bytestart=0&byteend=9'),null);
  assert.equal(fbcdnTrack('https://evilfbcdn.net/a.mp4?bytestart=0'),null);
  assert.equal(fbcdnTrack('http://video.xx.fbcdn.net/a.mp4?bytestart=0'),null);
  assert.equal(fbcdnTrack('https://video.xx.fbcdn.net/a.mp4?efg=%%%&bytestart=0').kind,'');
});

test('Instagram video tracks are paired with their own audio and the clicked reel is preferred',()=>{
  const v1=fbcdnTrack(ig('v1',{vencode_tag:'dash_720p_video',xpv_asset_id:1,duration_s:15}));
  const a1=fbcdnTrack(ig('a1',{vencode_tag:'dash_heaac_audio',xpv_asset_id:1,duration_s:15}));
  const v2=fbcdnTrack(ig('v2',{vencode_tag:'dash_480p_video',xpv_asset_id:2,duration_s:40}));
  const a2=fbcdnTrack(ig('a2',{vencode_tag:'dash_heaac_audio',xpv_asset_id:2,duration_s:40}));
  const item=t=>({url:t.url,mime:'video/mp4',format:'MP4',quality:t.quality,trackKind:t.kind,assetId:t.assetId,duration:t.duration});
  const all=[v1,a1,v2,a2].map(item);
  const reel1=mediaChoices(all,{duration:15.04});
  assert.deepEqual(reel1.map(c=>[c.url,c.audioState]),[[v1.url,'Video + audio'],[a1.url,'Audio only']]);
  assert.equal(reel1[0].audioUrl,a1.url);assert.equal(reel1[0].outputFormat,'mp4');assert.equal(reel1[1].outputFormat,'mp3');
  // Without a duration match, every reel is offered, each with its own audio.
  const any=mediaChoices(all,{duration:NaN});
  assert.equal(any.find(c=>c.url===v2.url).audioUrl,a2.url);
  assert.equal(any.filter(c=>c.audioState==='Video + audio').length,2);
  // A video track whose audio was never seen is labelled honestly.
  assert.equal(mediaChoices([item(v2)],{})[0].audioState,'Video only (silent)');
});
