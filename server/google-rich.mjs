// Shared pure Docs structural normalization. No storage, user identity or credentials.
import {safeUrl,safeRaster,validateBlocks} from '../src/features/knowledge/validate.ts';
export const IMAGE_LIMIT=240000;
export async function rasterFor(uri,fetcher=fetch){
 let u;try{u=new URL(uri);}catch{throw Error('UNSUPPORTED_FORMAT');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!/^([a-z0-9-]+\.)*googleusercontent\.com$/.test(u.hostname))throw Error('UNSUPPORTED_FORMAT');
 const r=await fetcher(u.href,{method:'GET',redirect:'error',credentials:'omit',headers:{Accept:'image/png,image/jpeg,image/gif,image/webp'},signal:AbortSignal.timeout(5000)});
 const mime=r.headers.get('content-type')?.split(';')[0];if(!r.ok||!['image/png','image/jpeg','image/gif','image/webp'].includes(mime)||!r.body)throw Error('UNSUPPORTED_FORMAT');
 const chunks=[];let size=0;const reader=r.body.getReader();try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>IMAGE_LIMIT){await reader.cancel();throw Error('SOURCE_TOO_LARGE');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 return safeRaster('data:'+mime+';base64,'+Buffer.concat(chunks).toString('base64'));
}
// URLs from image objects remain internal until raster hydration; never return them in an API payload.
export function parseGoogle(doc,{fail,images=new Map()}){
 if(!Array.isArray(doc.tabs)||!doc.tabs.length)fail('INVALID_DOCUMENT');
 const blocks=[];let plain='',rich=false;
 function appendPlain(s){plain+=s;if(plain.length>100000)fail('SOURCE_TOO_LARGE');}
 const bad=()=>fail('UNSUPPORTED_FORMAT');
 const suggested=o=>Object.keys(o??{}).some(k=>k.startsWith('suggested')&&(Array.isArray(o[k])?o[k].length:Object.keys(o[k]??{}).length));
 function para(p,d){
  if(!Array.isArray(p.elements)||suggested(p))bad();
  const runs=[];
  for(const e of p.elements){
   if(Object.keys(e).some(k=>!['startIndex','endIndex','textRun','inlineObjectElement'].includes(k)))bad();
   if(e.inlineObjectElement&&!e.textRun){
    const v=e.inlineObjectElement;if(suggested(v))bad();
    const object=d.inlineObjects?.[v.inlineObjectId]?.inlineObjectProperties?.embeddedObject;
    const uri=object?.imageProperties?.contentUri;if(typeof uri!=='string'||!images.has(uri))bad();
    const alt=object.description||object.title||'Зображення Google Docs';
    runs.push({kind:'image',alt,data:images.get(uri)});rich=true;continue;
   }
   const r=e.textRun;if(typeof r?.content!=='string'||suggested(r))bad();
   const style=r.textStyle??{};if(style.smallCaps===true||style.baselineOffset&&!['NONE','BASELINE_OFFSET_UNSPECIFIED'].includes(style.baselineOffset))bad();
   const marks=[];for(const [key,mark] of [['bold','bold'],['italic','italic'],['underline','underline'],['strikethrough','strike']])if(style[key]===true)marks.push(mark);
   if(/^(courier( new)?|consolas|roboto mono|source code pro|monospace)$/i.test(style.weightedFontFamily?.fontFamily??''))marks.push('code');
   let url=null;if(style.link){try{url=safeUrl(style.link.url);}catch{bad();}}
   if(marks.length||url)rich=true;
   runs.push({kind:'text',text:r.content,marks,url});appendPlain(r.content);
  }
  const last=runs.at(-1);if(last?.kind==='text')last.text=last.text.replace(/\n$/,'');
  const named=p.paragraphStyle?.namedStyleType??'NORMAL_TEXT';
  if(!['NORMAL_TEXT','TITLE','SUBTITLE','HEADING_1','HEADING_2','HEADING_3','HEADING_4','HEADING_5','HEADING_6'].includes(named))bad();
  const level=named==='NORMAL_TEXT'?0:named==='TITLE'||named==='SUBTITLE'?1:Number(named.slice(-1));
  if(level)rich=true;
  return {runs,level};
 }
 function tab(t,depth=0){
  if(depth>20)bad();const d=t.documentTab;if(!Array.isArray(d?.body?.content))fail('INCOMPLETE_DOCUMENT');
  if(['headers','footers','footnotes','positionedObjects'].some(k=>Object.keys(d[k]??{}).length))bad();
  let list=null,listId=null;const counts=new Map();
  let fence=null;
  for(const e of d.body.content){
   if(e.sectionBreak&&e.startIndex===undefined&&e.endIndex===1)continue;
   if(e.paragraph){
    const p=e.paragraph;const {runs,level}=para(p,d);
    const text=runs.map(r=>r.kind==='text'?r.text:'').join('');
    const simple=runs.every(r=>r.kind==='text'&&!r.url&&r.marks.length===0);
    if(fence){if(p.bullet||!simple)bad();if(text===fence.marker){if(!fence.lines.join('\n').trim())bad();blocks.push({type:'code',text:fence.lines.join('\n'),language:fence.language});fence=null;}else fence.lines.push(text);continue;}
    const start=simple&&!p.bullet&&/^(`{3,})([a-zA-Z0-9_+-]{0,24})$/.exec(text);
    if(start){list=null;fence={marker:start[1],language:start[2]||'text',lines:[]};rich=true;continue;}
    if(p.bullet){
     rich=true;const {listId:id,nestingLevel:depth=0}=p.bullet;const n=d.lists?.[id]?.listProperties?.nestingLevels?.[depth];if(!n||!Number.isInteger(depth)||depth<0||depth>8)bad();
     if(!list||listId!==id){if(depth!==0)bad();list={type:'rich-list',items:[]};blocks.push(list);listId=id;}
     if(depth>(list.items.at(-1)?.depth??0)+1)bad();
     let counters=counts.get(id);if(!counters){counters=[];counts.set(id,counters);}counters.length=Math.min(counters.length,depth+1);
     const initial=['ALPHA','UPPER_ALPHA','ROMAN','UPPER_ROMAN'].includes(n.glyphType)&&n.startNumber===0?1:n.startNumber??1;if(!Number.isInteger(initial)||initial<0||initial>999999)bad();counters[depth]=(counters[depth]??initial-1)+1;
     let label=n.glyphSymbol;if(!label){if(!['DECIMAL','ZERO_DECIMAL','ALPHA','UPPER_ALPHA','ROMAN','UPPER_ROMAN'].includes(n.glyphType))bad();
      const fmt=n.glyphFormat??('%'+depth+'.');label=fmt.replace(/%(\d)/g,(_,i)=>{const spec=d.lists[id].listProperties.nestingLevels[Number(i)];const count=counters[Number(i)];if(!spec||!Number.isInteger(count)||count<0||count>999999)bad();return glyph(count,spec.glyphType,bad);});}
     list.items.push({depth,label,runs});continue;
    }
    list=null;listId=null;
    if(!text.trim()&&runs.every(r=>r.kind==='text'))continue;
    if(simple&&!level)blocks.push({type:'paragraph',text});else blocks.push({type:'rich-paragraph',level,runs});
   }else if(e.table){
    if(fence)bad();list=null;rich=true;const rows=e.table.tableRows;if(!Array.isArray(rows)||!rows.length)bad();
    if(e.table.rows!==undefined&&e.table.rows!==rows.length)bad();const result=rows.map(row=>{if(!Array.isArray(row.tableCells)||!row.tableCells.length)bad();return row.tableCells.map(cell=>{
     if((cell.tableCellStyle?.rowSpan??1)!==1||(cell.tableCellStyle?.columnSpan??1)!==1||!Array.isArray(cell.content))bad();
     return cell.content.flatMap((node,i)=>{if(!node.paragraph||node.paragraph.bullet)bad();return [...(i?[{kind:'text',text:'\n',marks:[],url:null}]:[]),...para(node.paragraph,d).runs];});
    });});if(e.table.columns!==undefined&&result.some(row=>row.length!==e.table.columns))bad();blocks.push({type:'rich-table',rows:result});
   }else bad();
  }
  if(fence)bad();for(const child of t.childTabs??[])tab(child,depth+1);
 }
 for(const t of doc.tabs)tab(t);
 try{return {blocks:validateBlocks(blocks),plain,rich};}catch{bad();}
}
function glyph(n,type,bad){if(type==='DECIMAL')return String(n);if(type==='ZERO_DECIMAL')return String(n).padStart(2,'0');if(type==='ALPHA'||type==='UPPER_ALPHA'){if(n<1)bad();let s='';while(n){n--;s=String.fromCharCode(97+n%26)+s;n=Math.floor(n/26);}return type==='UPPER_ALPHA'?s.toUpperCase():s;}if(type==='ROMAN'||type==='UPPER_ROMAN'){if(n<1||n>3999)bad();let s='';for(const [v,c] of [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']])while(n>=v){s+=c;n-=v;}return type==='ROMAN'?s.toLowerCase():s;}bad();}
export async function hydrateGoogleImages(doc,fetcher,fail){
 const images=new Map();let total=0;
 async function tab(t,depth=0){if(depth>20)fail('UNSUPPORTED_FORMAT');for(const value of Object.values(t.documentTab?.inlineObjects??{})){const uri=value?.inlineObjectProperties?.embeddedObject?.imageProperties?.contentUri;if(typeof uri!=='string')fail('UNSUPPORTED_FORMAT');if(images.has(uri))continue;if(images.size>=4)fail('SOURCE_TOO_LARGE');try{const raster=await rasterFor(uri,fetcher);total+=raster.length;if(total>480000)fail('SOURCE_TOO_LARGE');images.set(uri,raster);}catch(e){fail(e.message==='SOURCE_TOO_LARGE'?'SOURCE_TOO_LARGE':'UNSUPPORTED_FORMAT');}}for(const c of t.childTabs??[])await tab(c,depth+1);}
 for(const t of doc.tabs??[])await tab(t);return images;
}
