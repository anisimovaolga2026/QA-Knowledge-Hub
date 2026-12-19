export type Base = 'light' | 'dark';
export type Mode = Base | 'system' | 'custom';
export type Palette = { bg: string; surface: string; text: string; accent: string };
export type Preferences = { mode: Mode; size: 14|16|18|20; custom: {base: Base; colors: Palette} | null };
export const defaults: Preferences = {mode:'system',size:16,custom:null};
export const key = 'qakh.preferences';
export const bases: Record<Base, Palette> = {light:{bg:'#F1F0EC',surface:'#FBF9F5',text:'#242624',accent:'#246B4D'},dark:{bg:'#101118',surface:'#161A22',text:'#F0F2F4',accent:'#68C49B'}};
export const isHex = (s: unknown): s is string => typeof s==='string' && /^#[\da-f]{6}$/i.test(s);
export function luminance(s:string) {return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);}
export function ratio(a:string,b:string) {const x=luminance(a),y=luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export const against = (c:string,p:Palette)=>Math.min(ratio(c,p.bg),ratio(c,p.surface));
function mix(a:string,b:string,amount:number){return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-amount)+parseInt(b.slice(i,i+2),16)*amount).toString(16).padStart(2,'0')).join('');}
export function validate(p:Palette) {if(!Object.values(p).every(isHex))return {ok:false,ratio:0,message:'Введіть коректні HEX-коди #RRGGBB.'};const r=Math.min(against(p.text,p),against(p.accent,p));return {ok:r>=4.5,ratio:r,message:r>=4.5?'Контраст основного тексту й акценту достатній.':'Текст та акцент повинні мати контраст щонайменше 4.5:1 на обох фонах.'};}
export function tokens(p:Palette,base:Base,custom=false):Record<string,string>{
  const fixed=base==='light'?{muted:'#62665F',border:'#D8D8D0',control:'#858980',selected:'#E4EFE8',success:'#246B4D',warning:'#805000',danger:'#A12935',info:'#285C91'}:{muted:'#AAB3C1',border:'#303640',control:'#798391',selected:'#20382F',success:'#68C49B',warning:'#E8BB66',danger:'#F18B91',info:'#92BDF2'};
  const best=(c:string,threshold=4.5)=>against(c,p)>=threshold?c:p.text;
  const selected=mix(p.surface,p.accent,.10);
  return {bg:p.bg,surface:p.surface,text:p.text,accent:p.accent,'on-accent':ratio(p.accent,'#000000')>=ratio(p.accent,'#FFFFFF')?'#000000':'#FFFFFF',muted:custom?best(mix(p.text,p.surface,.23)):fixed.muted,border:custom?mix(p.surface,p.text,.18):fixed.border,'control-border':custom?best(mix(p.surface,p.text,.65),3):fixed.control,selected:custom?(ratio(p.accent,selected)>=4.5?selected:p.surface):fixed.selected,focus:p.accent,success:custom?best(fixed.success):fixed.success,warning:custom?best(fixed.warning):fixed.warning,danger:custom?best(fixed.danger):fixed.danger,info:custom?best(fixed.info):fixed.info};
}
export function parsePreferences(raw:string|null):Preferences {try {const p=JSON.parse(raw??'null'); if(!p||typeof p!=='object')return {...defaults};const c=p.custom;const custom=c&&(c.base==='light'||c.base==='dark')&&c.colors&&['bg','surface','text','accent'].every(k=>isHex(c.colors[k]))&&validate(c.colors).ok?{base:c.base as Base,colors:{bg:c.colors.bg,surface:c.colors.surface,text:c.colors.text,accent:c.colors.accent}}:null;const mode:Mode=['light','dark','system','custom'].includes(p.mode)&&!(p.mode==='custom'&&!custom)?p.mode:'system';return {mode,size:[14,16,18,20].includes(p.size)?p.size:16,custom};}catch{return {...defaults};}}
export function resolve(p:Preferences,systemDark:boolean){const base:Base=p.mode==='custom'&&p.custom?p.custom.base:p.mode==='system'||p.mode==='custom'?(systemDark?'dark':'light'):p.mode;return {base,colors:p.mode==='custom'&&p.custom?p.custom.colors:bases[base],custom:p.mode==='custom'&&!!p.custom};}
export function apply(p:Preferences,systemDark:boolean,root:HTMLElement){const r=resolve(p,systemDark);root.dataset.theme=r.base;root.style.colorScheme=r.base;root.style.fontSize=`${p.size/16*100}%`;for(const [k,v] of Object.entries(tokens(r.colors,r.base,r.custom)))root.style.setProperty(`--color-${k}`,v);}
