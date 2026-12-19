// Explicit opt-in keeps pre-existing plain text documents unchanged.
export const FORMAT_HEADER='<!-- qkh:markdown-v1 -->\n';
export const BODY_LIMIT=100000;
export type DraftFormat='plain'|'markdown';
export {blocks,inline} from '../shared/markdown.ts';
export type {Block,Inline} from '../shared/markdown.ts';
export function decodeBody(body:string):{format:DraftFormat;text:string}{return body.startsWith(FORMAT_HEADER)?{format:'markdown',text:body.slice(FORMAT_HEADER.length)}:{format:'plain',text:body};}
export function encodeBody(format:DraftFormat,text:string):string{const body=format==='markdown'?FORMAT_HEADER+text:text;if(body.length>BODY_LIMIT||body.includes('\0')||(format==='plain'&&body.startsWith(FORMAT_HEADER)))throw Error('INVALID_FORMATTED_BODY');return body;}
export function escapePlain(text:string){return text.replace(/[\\`*#|_.<>+\-]/g,'\\$&');}
export type FormatAction='bold'|'italic'|'heading'|'list'|'ordered'|'code'|'table';
export function insertFormat(text:string,start:number,end:number,action:FormatAction){
 const a=Math.min(text.length,Math.max(0,start)),b=Math.min(text.length,Math.max(a,end));const selection=text.slice(a,b);let insert:string;
 switch(action){case 'bold':insert=`**${selection||'текст'}**`;break;case 'italic':insert=`*${selection||'текст'}*`;break;case 'heading':insert=`# ${selection||'Заголовок'}`;break;case 'list':insert=(selection||'Пункт').split('\n').map(s=>'- '+s).join('\n');break;case 'ordered':insert=(selection||'Пункт').split('\n').map((s,i)=>`${i+1}. ${s}`).join('\n');break;case 'code':{const content=selection||'code';let fenceLength=3;for(const match of content.matchAll(/`+/g))fenceLength=Math.max(fenceLength,match[0].length+1);const fence='`'.repeat(fenceLength);insert=fence+'\n'+content+'\n'+fence;break;}case 'table':insert='| Колонка 1 | Колонка 2 |\n| --- | --- |\n| '+(selection?selection.replace(/\\/g,'\\\\').replace(/\|/g,'\\|').replace(/\r\n?|\n/g,' '):'Значення')+' | Значення |';break;}
 if(action!=='bold'&&action!=='italic'){if(a>0&&text[a-1]!=='\n')insert='\n'+insert;if(b<text.length&&text[b]!=='\n')insert+='\n';}
 const result=text.slice(0,a)+insert+text.slice(b);if(result.length+FORMAT_HEADER.length>BODY_LIMIT)throw Error('INVALID_FORMATTED_BODY');return {text:result,caret:a+insert.length};
}
