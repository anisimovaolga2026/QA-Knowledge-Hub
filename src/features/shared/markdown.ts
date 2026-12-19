// Safe, dependency-free Markdown subset shared by personal and public content.
export type Inline={kind:'text'|'bold'|'italic'|'code';text:string};
export type Block=
 | {kind:'paragraph';text:string}
 | {kind:'heading';level:2|3|4;text:string}
 | {kind:'list';ordered:boolean;start:number;items:string[]}
 | {kind:'code';text:string;language:string}
 | {kind:'table';header:string[];rows:string[][]};
const unescapeText=(s:string)=>s.replace(/\\([\\`*#|_.<>+\-])/g,'$1');
export function inline(text:string):Inline[]{
 const out:Inline[]=[];let last=0;const re=/\\[\\`*#|_.<>+\-]|`([^`\n]{1,512})`|\*\*((?:\\[^\n]|[^*\\\n]){1,512})\*\*|\*((?:\\[^\n]|[^*\\\n]){1,512})\*/g;
 function add(kind:Inline['kind'],value:string){if(!value)return;const prev=out.at(-1);if(kind==='text'&&prev?.kind==='text')prev.text+=value;else out.push({kind,text:value});}
 for(const m of text.matchAll(re)){const i=m.index!;add('text',text.slice(last,i));if(m[0][0]==='\\')add('text',m[0].slice(1));else if(m[1]!==undefined)add('code',m[1]);else if(m[2]!==undefined)add('bold',unescapeText(m[2]));else add('italic',unescapeText(m[3]));last=i+m[0].length;}
 add('text',text.slice(last));return out;
}
function cells(line:string):string[]|null{const s=line.trim();if(!s.startsWith('|')||!s.endsWith('|'))return null;const parts:string[]=[];let buf='';for(let i=1;i<s.length-1;i++){const c=s[i];if(c==='\\'&&i+1<s.length-1){buf+=c+s[++i];}else if(c==='|'){parts.push(buf.trim());buf='';if(parts.length>=12)return null;}else buf+=c;}parts.push(buf.trim());return parts.length>=2?parts:null;}
export function blocks(text:string):Block[]{
 const lines=text.replace(/\r\n?/g,'\n').split('\n');const out:Block[]=[];
 for(let i=0;i<lines.length;){const line=lines[i];if(!line.trim()){i++;continue;}
  const fence=/^(`{3,})([a-zA-Z0-9_+-]{0,24})[ \t]*$/.exec(line);if(fence){let j=i+1;while(j<lines.length&&!(lines[j].trimEnd()===fence[1]))j++;if(j<lines.length){out.push({kind:'code',language:fence[2],text:lines.slice(i+1,j).join('\n')});i=j+1;continue;} // An unfinished fence is plain text, not executable markup.
   out.push({kind:'paragraph',text:lines.slice(i).join('\n')});break;}
  const heading=/^(#{1,3})\s+(.+)$/.exec(line);if(heading){out.push({kind:'heading',level:(heading[1].length+1) as 2|3|4,text:heading[2]});i++;continue;}
  const head=cells(line),sep=i+1<lines.length?cells(lines[i+1]):null;
  if(head&&sep&&head.length===sep.length&&sep.every(s=>/^:?-{3,}:?$/.test(s))){const rows:string[][]=[];let j=i+2;for(;j<lines.length;j++){const row=cells(lines[j]);if(!row||row.length!==head.length)break;rows.push(row);}out.push({kind:'table',header:head,rows});i=j;continue;}
  const item=/^(- |\d{1,6}\. )(.+)$/.exec(line);if(item){const ordered=item[1]!=='- ';const items=[item[2]];let j=i+1;for(;j<lines.length;j++){const next=/^(- |\d{1,6}\. )(.+)$/.exec(lines[j]);if(!next||(next[1]!=='- ')!==ordered)break;items.push(next[2]);}out.push({kind:'list',ordered,start:ordered?parseInt(item[1],10):1,items});i=j;continue;}
  out.push({kind:'paragraph',text:line});i++;
 }return out;
}
