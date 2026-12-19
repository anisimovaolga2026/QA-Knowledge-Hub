import {blocks,inline} from '../src/features/shared/markdown.ts';
const runs=text=>inline(text).map(({kind,text})=>({kind:'text',text,marks:kind==='text'?[]:[kind],url:null}));
export function publicMarkdown(text){
 if(typeof text!=='string'||!text.trim()||text.length>100000||text.includes('\0'))throw Error('Invalid Markdown body');
 return blocks(text).map(block=>{
  switch(block.kind){
   case 'heading':return {type:'rich-paragraph',level:block.level-1,runs:runs(block.text)};
   case 'paragraph':return {type:'rich-paragraph',level:0,runs:runs(block.text)};
   case 'list':return {type:'rich-list',items:block.items.map((item,i)=>({depth:0,label:block.ordered?String(block.start+i)+'.':'•',runs:runs(item)}))};
   case 'code':return block.text.trim()?{type:'code',text:block.text,language:block.language||'text'}:{type:'paragraph',text:'```'+block.language+'\n'+block.text+'\n```'};
   case 'table':return {type:'rich-table',rows:[block.header,...block.rows].map(row=>row.map(runs))};
   default:throw Error('Unknown Markdown block');
  }
 });
}
