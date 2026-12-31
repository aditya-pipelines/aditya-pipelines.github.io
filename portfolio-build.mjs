// Portfolio 4.1. Adaptive A4 PDF. GitHub Actions build and browser editor. No npm packages or write credentials.
// This folder is for public data. Never place a private V2 backup here.
import {readFileSync, writeFileSync, mkdirSync, lstatSync, statSync, existsSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('.',import.meta.url));
const limit=1024*1024;
const commonCSS=read('portfolio-theme.css',limit);

function read(file,max){
 const path=join(root,file),s=lstatSync(path);
 assert(s.isFile()&&s.size<=max,'Expected a regular file of a supported size: '+file);
 return readFileSync(path,'utf8');
}
function load(kind){
 const raw=read('portfolio-'+kind+'.json',kind==='profile'?12*limit:2*limit);
 const data=JSON.parse(raw);
 assert(data&&typeof data==='object'&&!Array.isArray(data),'Expected a JSON object in '+kind);
 return data;
}
let imageBytes=0;
function legacyPicture(raw){
 assert(typeof raw==='string'&&raw.length<=500,'Invalid filename.'); const path=raw.trim();
 if(!path)return '';
 let clean=path.replace(/^\/+/,'');

 // Older uploads sometimes ended up at the top level under profile.jpeg.
 // Only a configured profile image may fall back to these exact names.
 const personal=/^(?:portfolio-images\/)?profile\.jpe?g$/i.test(clean);
 if(personal){
   const options=[clean,'portfolio-images/profile.jpeg','portfolio-images/profile.jpg','profile.jpeg','profile.jpg'];
   if(!clean.includes('/'))options.splice(1,0,'portfolio-images/'+clean);
   clean=options.find(n=>existsSync(join(root,n)))||clean;
 }
 assert((clean.startsWith('portfolio-images/')||personal)&&!/[\\?#\x00-\x1f]/.test(clean),'Choose a file in portfolio-images.');
 let cursor=root;
 const parts=clean.split('/');
 for(const [i,name] of parts.entries()){
  assert(name&&name!=='.'&&name!=='..'&&!name.startsWith('.'),'Invalid image path.');
  cursor=join(cursor,name);
  const item=lstatSync(cursor);
  assert(i===parts.length-1?item.isFile():item.isDirectory(),'Images must be regular files.');
 }
 const size=statSync(cursor).size;
 assert(size>12&&size<=3*limit,'Public photos and cover images must be 3 MiB or smaller.');
 imageBytes+=size;
 assert(imageBytes<=10*limit,'Keep displayed images under 10 MiB in total.');
 const buf=readFileSync(cursor),header=buf.toString('hex',0,12);
 const kind=header.startsWith('ffd8ff')&&/\.jpe?g$/i.test(clean)?'jpeg':
   header.startsWith('89504e470d0a1a0a')&&/\.png$/i.test(clean)?'png':
   header.startsWith('52494646')&&header.endsWith('57454250')&&/\.webp$/i.test(clean)?'webp':'';
 assert(kind,'Use a JPG, PNG or WebP with the correct file extension.');
 return 'data:image/'+kind+';base64,'+buf.toString('base64');
}

// Shared validation, résumé generation and view rendering used by both environments.
function portfolioTools(commonCSS,asset,assert,repository=''){
 // Derive the homepage only for GitHub Pages user sites, including in draft previews.
 const [account,projectName]=repository.toLowerCase().split('/');
 const homepage=/^[a-z0-9-]+$/.test(account)&&projectName===account+'.github.io'?'https://'+projectName+'/':'';
 const picture=asset;
 const limit=1024*1024;
function validatePublic(data){
 if(typeof data==='string'){
  if(/^\s*data:/i.test(data))throw Error('Inline uploads are not supported. Use public image fields.');
 }else if(data&&typeof data==='object'){
  for(const [k,v] of Object.entries(data)){
   if(['format','files','attachments','private','password','token','__proto__','constructor','prototype'].includes(k)){
    throw Error('Unexpected field. Use public CMS content only. Never commit a backup or a secret.');
   }
   validatePublic(v);
  }
 }
}
const text=(v,max=120,label='Text')=>{
 if(v==null)return '';
 assert(typeof v==='string' || typeof v==='number',label+' must be text.');
 const out=String(v).trim();
 assert(out.length<=max,label+' exceeds '+max+' characters.');
 return out;
};
const needed=(v,max,k)=>{const value=text(v,max,k);assert(value,'Missing '+k);return value};
const list=(v,n,label)=>{
 if(v==null)return [];
 assert(Array.isArray(v)&&v.length<=n,label+' must be a list of at most '+n);
 assert(v.every(i=>i&&typeof i==='object'&&!Array.isArray(i)),'Invalid item in '+label);
 return v;
};
function bool(v,fallback=false){
 if(v==null||v==='')return fallback;
 assert(typeof v==='boolean','Invalid toggle. Choose true or false.');
 return v;
}
function choice(value,options,fallback){
 if(value==null||value==='')return fallback;
 assert(typeof value==='string'&&options.includes(value),'Unknown selection. Choose one of '+options.join(', '));
 return value;
}
function url(v){
 const s=text(v,500,'URL');
 assert(!s||safeLink(s),'Use a complete HTTPS address or a plain email address.');
 return s;
}
function normalize(profile,content,d){
 validatePublic([profile,content,d]);
 const prefs={...defaults};
 const words=d.labels||{};
 for(const k of Object.keys(labelDefaults))prefs[k]=text(words[k],60,k)||defaults[k];
 for(const k of ['nav','logo','dot','footerOn','sectionIcon','showGrid','allowTheme','contactBar'])prefs[k]=bool(d[k],true);
 for(const k of ['showCV','showPDF','resumeBio'])prefs[k]=bool(profile[k],true);
 prefs.available=bool(profile.available);
 prefs.badge=text(profile.badge,60)||defaults.badge;
 prefs.cvTitle=text(profile.cvTitle);
 prefs.cvBio=text(profile.cvBio,1500);
 prefs.tabTitle=text(d.tabTitle);
 prefs.accent=text(d.accent,7);
 assert(!prefs.accent||/^#[0-9a-f]{6}$/i.test(prefs.accent),'Use a six-digit hex accent color.');
 prefs.align=choice(d.align,['right','left'],'right');
 prefs.shape=choice(d.shape,['round','soft','square'],'round');
 prefs.size=choice(d.size,['normal','large','small'],'normal');
 prefs.density=choice(d.density,['compact','regular'],'regular');
 prefs.photoShape=choice(d.photoShape,['circle','soft','square'],'soft');
 const result={
  name:needed(profile.name,70,'Profile name'),mark:text(profile.mark,5),
  role:text(profile.role,110),label:text(profile.label,60),bio:text(profile.bio,1500),footer:text(profile.footer),
  theme:choice(d.theme,Object.keys(themes),'orange'),face:choice(d.face,['sans','serif','mono'],'sans'),
  dark:bool(d.dark),prefs,sections:[],links:[],
  art:choice(profile.art,['auto','photo','sculpture','bloom','orbit','none'],'auto'),photo:''
 };
 if(result.art==='auto')result.art=profile.photo?'photo':'sculpture';
 if(result.art==='photo'){
  result.photo=picture(profile.photo);
  assert(result.photo,'Upload a photo or choose Automatic artwork.');
 }
 for(const link of list(profile.links,16,'Profile links')){
  if(bool(link.hideFromSite))continue;
  const href=url(link.url);assert(href,'Every contact link needs an address.');
  result.links.push({title:text(link.title,50)||href,url:href,button:bool(link.button),cv:!bool(link.omitFromCV)});
 }
 // Don't add a second portfolio link or revive one the owner has omitted.
 result.siteURL=homepage&&!(profile.links||[]).some(l=>safeLink(l.url)===homepage)?homepage:'';
 let count=0;
 for(const section of list(content.sections,30,'Sections')){
  if(bool(section.hideFromSite))continue;
  const type=choice(section.kind,Object.keys(types).filter(k=>k!=='documents'),'custom');
  const s={
   type,title:needed(section.title,60,'section heading'),summary:text(section.summary,900),
   nav:!bool(section.omitFromMenu),navTitle:text(section.navTitle,36),jump:text(section.jump,45),
   filter:bool(section.filter),cv:!bool(section.omitFromCV),items:[],
   layout:choice(section.layout,Object.keys(layouts),'list')
  };
  for(const it of list(section.entries,60,'Entries')){
   if(bool(it.hideFromSite))continue;
   assert(++count<=180,'Use at most 180 displayed entries in total.');
   const tags=text(it.tags,240);
   const nums=type==='activity'?activityNumbers(text(it.counts,440)):[];
   s.items.push({
    title:needed(it.title,120,'entry title'),sub:text(it.sub,180),text:text(it.description,2400),
    date:text(it.period,60),url:url(it.url),caption:text(it.caption,50),demo:url(it.demo),demoText:text(it.demoText,50),
    tags,counts:nums.join(', '),cv:!bool(it.omitFromCV),
    icon:choice(it.icon,Object.keys(iconList),'auto'),symbol:text(it.symbol,5),
    cover:picture(it.cover),alt:text(it.alt,140),
    extra:list(it.extra,15,'Extra fields').map(f=>({
     label:needed(f.label,45,'extra field name'),value:needed(f.value,300,'extra field value')
    }))
   });
  }
  if(s.items.length)result.sections.push(s);
 }
 return result;
}



// Inline vector icons and style options
const glyphs={
 sun:'M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 edit:'M4 20l1-5L17 3a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L9 19ZM14 6l4 4',
 paper:'M6 2h8l5 5v14H5V2h1M14 2v6h5M9 12h6M9 16h5',
 save:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 export:'M12 16V3m-5 5 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 eye:'M2 12q10-16 20 0Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 plus:'M12 4v16M4 12h16', x:'M5 5l14 14M19 5 5 19',
 menu:'M3 7h18M3 12h18M3 17h18',
 chain:'M10 13a4 4 0 0 0 6 0l4-4a4.2 4.2 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4.2 4.2 0 0 0 6 6l2-2',
 mail:'M2 5h20v14H2ZM2 6l10 7L22 6',
 school:'M1 9l11-6 11 6-11 6ZM5 12v5q7 6 14 0v-5M22 10v7',
 code:'M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18',
 medal:'M19 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0M8 15l-1 7 5-3 5 3-1-7',
 case:'M2 7h20v13H2ZM8 7V4h8v3M2 12q10 4 20 0M12 13v3',
 folder:'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z',
 lock:'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v2',
 up:'M6 15l6-6 6 6', down:'M6 9l6 6 6-6',
 trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7M14 10v7',
 tick:'M4 12l5 5L20 6', moon:'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z',
 person:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
};
function icon(k,size=19){
 return `<svg width="${size}" height="${size}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[k]||glyphs.paper}"/></svg>`;
}
const burst='<svg class="burst" aria-hidden="true" viewBox="0 0 36 36" stroke="currentColor" stroke-width="5.4">'+Array.from({length:6},(_,i)=>'<path transform="rotate('+i*30+' 18 18)" d="M18 1v34"/>').join('')+'</svg>';
const escapeText=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const E=escapeText;
function safeLink(raw){
 const s=String(raw||'').trim();
 if(!s||/[\s\u0000-\u001f\u007f]/.test(s))return '';
 if(/^[\w.+-]+@[a-z\d.-]+\.[a-z]{2,}$/i.test(s))return 'mailto:'+s;
 if(!/^https:\/\//i.test(s))return '';
 try{const u=new URL(s);return u.protocol==='https:'&&u.hostname&&!u.username&&!u.password?u.href:''}catch{return ''}
}
function link(url,label){
 const h=safeLink(url);if(!h)return '';
 return `<a class="external" target="_blank" rel="noopener noreferrer" href="${E(h)}">${icon(h.startsWith('mailto:')?'mail':'chain',17)}${E(label||url)}</a>`;
}
const themes={orange:['#ff5219','0deg'],blue:['#2d65fc','216deg'],green:['#009873','131deg'],purple:['#9952ea','256deg'],pink:['#e63076','315deg']};
const types={focus:'Interests',skills:'Technical skills',education:'Education',projects:'Featured projects',experience:'Experience',certificates:'Certifications',results:'Academic results',awards:'Achievements',documents:'Documents',about:'About me',coding:'Coding profiles',activity:'GitHub activity',contact:'Contact',custom:'Custom section'};
const layouts={list:'List',cards:'Cards',timeline:'Timeline',gallery:'Image gallery',text:'Plain text'};
const iconList={auto:'Automatic',none:'No icon',code:'Code',school:'Education',medal:'Award',case:'Work',chain:'Link',mail:'Email',folder:'Folder',person:'Profile',database:'Database',terminal:'Terminal',nodes:'AI network',layers:'Layers',chart:'Chart',paper:'Document',custom:'My initials or symbol'};
Object.assign(glyphs,{
 database:'M3 6a9 3.5 0 1 0 18 0 9 3.5 0 1 0-18 0M3 6v12a9 3.5 0 0 0 18 0V6M3 12q9 7 18 0',
 terminal:'M2 4h20v16H2zM6 9l3 3-3 3M12 15h5',
 nodes:'M5 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M5 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0M9 6l6 5M9 18l6-5M7 7v10',
 layers:'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
 chart:'M3 3v18h18M8 17v-5M13 17V6M18 17V9',
 copy:'M8 8h13v13H8zM4 16H3V3h13v1'
});
const labelDefaults={contactTitle:'Get in touch',mode:'Switch light or dark theme',home:'Overview',cv:'View résumé',pdf:'Download PDF',back:'Back to top',close:'Close',print:'Print this page to save a PDF',link:'View link',demo:'Live demo',all:'All',week:'Weekly contributions',menu:'Sections'};
const defaults={...labelDefaults,badge:'Open to internships',available:false,nav:true,logo:true,dot:true,footerOn:true,showCV:true,showPDF:true,sectionIcon:true,showGrid:true,accent:'',align:'right',shape:'round',size:'normal',density:'regular',photoShape:'soft',tabTitle:'',cvBio:'',cvTitle:'',resumeBio:true};
function cvData(p){
 return {...p,bio:p.prefs.resumeBio?(p.prefs.cvBio||p.bio):'',role:p.prefs.cvTitle||p.role,links:p.links.filter(l=>l.cv),sections:p.sections.filter(s=>s.cv!==false).map(s=>({...s,items:s.items.filter(t=>t.cv)})).filter(s=>s.items.length)};
}
function activityNumbers(raw){
 if(!raw?.trim())return [];
 const nums=raw.trim().split(/[,\s]+/);
 if(nums.length>52||nums.some(x=>!/^\d{1,6}$/.test(x)))throw Error('Add up to 52 weekly counts, separated by commas.');
 return nums.map(Number);
}
function accentColor(p){return /^#[0-9a-f]{6}$/i.test(p.prefs.accent)?p.prefs.accent:themes[p.theme][0]}
function hueAngle(p){
 if(!p.prefs.accent)return themes[p.theme][1];
 const [r,g,b]=accentColor(p).slice(1).match(/../g).map(v=>parseInt(v,16));
 return Math.round(Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b)*180/Math.PI-15)+'deg';
}
function illustration(index){
 const pattern=[
 Array.from({length:9},(_,i)=>`<ellipse cx="26" cy="26" rx="22" ry="10.5" transform="rotate(${20*i} 26 26)"/>`).join(''),
 Array.from({length:10},(_,i)=>`<path d="M2 ${21+i*2} Q10 ${27+i*2} 18 ${15+i*2} T34 ${15+i*2} T50 ${9+i*2}"/>`).join(''),
 Array.from({length:6},(_,i)=>`<path d="M4 ${14+i*4.8}l22 -10 22 10 -22 10Z"/>`).join('')
 ];
 return '<svg class="motif" viewBox="0 0 52 52" stroke-width="1.45" stroke="currentColor" fill="none" aria-hidden="true">'+pattern[index%3]+'</svg>';
}
const fontWidths=[[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]];
// The same layout and PDF writer run in the editor and in GitHub Actions.
// Reflow at several readable sizes. Never drop a field just to meet a page target.
function makePDF(publicProfile){
 const p=cvData(publicProfile);
 const ink='0.085 0.115 0.15',body='0.14 0.20 0.26',muted='0.24 0.31 0.38',blue='0.08 0.29 0.43';
 const accent=accentColor(p).slice(1).match(/../g).map(c=>parseInt(c,16)/255);
 const shade=Math.min(0.71,0.40/(.213*accent[0]+.715*accent[1]+.072*accent[2]||1));
 const rust=accent.map(k=>(k*shade).toFixed(3)).join(' ');
 const unsupported=new Error('Use the print layout for non-Latin text');
 const clean=v=>{
  const t=String(v??'').normalize('NFC').replace(/[‘’]/g,"'").replace(/[“”]/g,'"')
   .replace(/[–—−‑]/g,'-').replace(/[•]/g,'·').replace(/…/g,'...').replace(/\s+/g,' ').trim();
  if(/[^\x20-\x7e\xa0-\xff]/.test(t))throw unsupported;
  return t;
 };
 const num=x=>String(Math.round(x*100)/100);
 const hex=s=>Array.from(s,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
 function measure(t,size,bold=0){
  let sum=0;
  for(const ch of t)sum+=fontWidths[bold][ch.charCodeAt(0)-32]||1000;
  return sum*size/1000;
 }
 function wrap(text,width,size,bold){
  const lines=[],blank=measure(' ',size,bold);
  let current='',used=0;
  const flush=()=>{if(current)lines.push(current);current='';used=0};
  for(const word of text.split(' ')){
   const len=measure(word,size,bold);
   if(current&&used+blank+len>width)flush();
   if(current){current+=' ';used+=blank}
   if(len<=width){current+=word;used+=len;continue}
   for(const ch of word){
    const n=measure(ch,size,bold);
    if(used+n>width)flush();
    current+=ch;used+=n;
   }
  }
  flush();return lines;
 }
 // A row contains measured runs (including links), all on the same baseline.
 // A block keeps an entry together, even on a longer multi-page resume.
 function layout(size,space,margin,stopEarly){
  const width=595-2*margin-1,available=842-2*margin;
  const pages=[[]],small=+(size-.6).toFixed(2),title=+(size+1.25).toFixed(2);
  let rows=pages[0],used=0,block=[];
  const part=(text,x=0,sz=size,b=0,color=body,url='')=>({text,x,sz,b,color,url});
  const row=(parts,gap=0,rule='')=>{
   const fs=Math.max(...parts.map(q=>q.sz));
   block.push({parts,gap:gap*space,rule,height:fs*(1.19+.105*space)});
  };
  function add(raw,sz=size,b=0,col=body,gap=0,x=0,href=''){
   const t=clean(raw);if(!t)return;
   for(const s of wrap(t,width-x,sz,b)){
    row([part(s,x,sz,b,col,href)],gap);gap=0;
   }
  }
  function commit(){
   const height=block.reduce((a,r)=>a+r.height+r.gap,0);
   if(used+height>available&&rows.length){
    if(stopEarly)return false;
    if(height-block[0].gap<=available||available-used<Math.min(height,100)){
     rows=[];pages.push(rows);used=0;
    }
   }
   for(const r of block){
    if(used+r.gap+r.height>available&&rows.length){
     if(stopEarly)return false;
     rows=[];pages.push(rows);used=0;
    }
    if(!rows.length)r.gap=0;
    used+=r.gap;r.y=842-margin-used-Math.max(...r.parts.map(q=>q.sz))*.92;
    used+=r.height;rows.push(r);
   }
   block=[];return true;
  }
  // Pack destinations at the right of a title or on a new line when needed.
  function inline(label,sz,b,col,trail,gap){
   const t=clean(label);
   const ends=trail.filter(q=>q.text).map(q=>({...q,w:measure(q.text,q.sz,q.b)}));
   let right=width;
   for(let j=ends.length-1;j>=0;j--){right-=ends[j].w;ends[j].x=right;right-=13}
   if(t&&(!ends.length?width:right)>=measure(t,sz,b)){
    row([part(t,0,sz,b,col),...ends],gap);
   }else{
    if(t)add(t,sz,b,col,gap);
    pack(ends,t?1:gap,14);
   }
  }
  function pack(runs,gap,between){
   let line=[],x=0;
   const flush=()=>{if(line.length){row(line,gap);gap=1}line=[];x=0};
   for(const q of runs){
    const len=measure(q.text,q.sz,q.b);
    if(x+len>width)flush();
    if(len>width){add(q.text,q.sz,q.b,q.color,gap,0,q.url);gap=1;continue}
    line.push({...q,x});x+=len+between;
   }
   flush();
  }
  const anchor=(label,url)=>part(clean(label),0,small,0,blue,safeLink(url));
  add(p.name,Math.min(30,size*2.72),1,ink);
  add([p.role,p.label].filter(Boolean).join('  |  '),size+1,1,muted,2);
  const contacts=p.links.map(l=>{
   const mail=safeLink(l.url).startsWith('mailto:');
   const label=mail?l.url:/^github$/i.test(l.title)?l.url.replace(/^https:\/\/(www\.)?/i,'').replace(/\/$/,''):l.title;
   return {mail,link:anchor(label,l.url)};
  }).sort((a,b)=>Number(b.mail)-Number(a.mail)).map(t=>t.link);
  if(p.siteURL&&contacts.length)contacts.push(anchor(p.siteURL.slice(8,-1),p.siteURL));
  pack(contacts,5,18);
  add(p.bio,size,0,body,10);
  if(!commit())return null;
  for(const sec of p.sections){
   const h=clean(sec.title).toUpperCase();
   const heads=wrap(clean(h),width,size+.4,1);
   for(const [n,s] of heads.entries())row([part(s,0,size+.4,1,rust)],n?0:17,n===heads.length-1?'section':'');
   add(sec.summary,size,0,muted,4);
   const indent=sec.type==='skills'?Math.min(width*.39,Math.max(108,...sec.items.map(i=>measure(clean(i.title),size,1)+12))):0;
   for(const [idx,i] of sec.items.entries()){
    const pad=idx===0?7:sec.type==='skills'?3:9;
    const facts=i.extra.map(f=>f.label+(f.value.length>25?' · ':' ')+f.value);
    const links=[];
    if(i.url)links.push(anchor(i.caption||p.prefs.link,i.url));
    if(i.demo)links.push(anchor(i.demoText||p.prefs.demo,i.demo));
    if(i.date)links.push(part(clean(i.date),0,small,1,muted));
    const tags=clean(i.tags),name=clean(i.title);
    const shortSkill=sec.type==='skills'&&tags&&!i.sub&&!i.text&&!facts.length&&!links.length&&!i.counts;
    if(shortSkill&&measure(name,size,1)+6<=indent){
     const [first,...more]=wrap(tags,width-indent,size,0);
     row([part(name,0,size,1,ink),part(first,indent)],pad);
     for(const next of more)row([part(next,indent)]);
    }else{
     inline(name,title,1,ink,links,pad);
     const extra=clean(facts.join('   ·   '));
     const compact=(sec.type==='education'||sec.type==='certificates')&&i.sub&&extra;
     if(compact)inline(i.sub,size,0,muted,[part(extra,0,small,1,ink)],1);
     else add(i.sub,size,0,muted,1);
     add(i.text,size,0,body,2);
     if(!compact)add(extra,small,1,muted,2);
     if(i.counts)add(p.prefs.week+' '+i.counts,small,0,muted,1);
     add(tags,small,0,muted,1.5);
    }
    if(!commit())return null;
   }
  }
  return {pages,margin,width};
 }
 let doc;
 try{
  for(const options of [[11.2,1.15,43],[10.9,1,41],[10.6,.86,39],[10.2,.75,36],[9.8,.62,33],[9.5,.5,30]]){
   doc=layout(...options,true);if(doc)break;
  }
  // More text than one sheet can hold: use readable type and retain all content.
  if(!doc)doc=layout(10.5,.92,40,false);
 }catch(err){if(err===unsupported)return '';throw err}
 const objs=['','<< /Type /Catalog /Pages 2 0 R >>','',...['Helvetica','Helvetica-Bold'].map(f=>'<< /Type /Font /Subtype /Type1 /BaseFont /'+f+' /Encoding /WinAnsiEncoding >>')];
 const kids=[],left=doc.margin,right=left+doc.width;
 for(const rows of doc.pages){
  const refs=[],ops=[];
  function stroke(x,y,to,color,wt){
   ops.push(color+' RG '+wt+' w '+num(x)+' '+num(y)+' m '+num(to)+' '+num(y)+' l S');
  }
  for(const r of rows){
   const y=r.y;
   for(const q of r.parts){
    const x=left+q.x,end=x+measure(q.text,q.sz,q.b);
    ops.push('BT /F'+q.b+' '+num(q.sz)+' Tf '+q.color+' rg '+num(x)+' '+num(y)+' Td <'+hex(q.text)+'> Tj ET');
    if(q.url){
     // Link targets are validated, encoded as hex, and never interpreted as PDF syntax.
     const rect=[x-1,y-q.sz*.29,end+1,y+q.sz*.88].map(num).join(' ');
     refs.push(objs.length+' 0 R');
     objs.push('<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect ['+rect+'] /A << /S /URI /URI <'+hex(q.url)+'> >> >>');
     stroke(x,y-1.7,end,'0.48 0.63 0.71',.48);
    }
    if(r.rule&&end+16<right)stroke(end+11,y+q.sz*.32,right,'0.76 0.81 0.84',.7);
   }
  }
  const commands=ops.join('\n')+'\n',id=objs.length;kids.push(id+' 0 R');
  const annots=refs.length?' /Annots ['+refs.join(' ')+']':'';
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F0 3 0 R /F1 4 0 R >> >> /Contents '+(id+1)+' 0 R'+annots+' >>');
  objs.push('<< /Length '+commands.length+' >>\nstream\n'+commands+'endstream');
 }
 objs[2]='<< /Type /Pages /Count '+doc.pages.length+' /Kids ['+kids.join(' ')+'] >>';
 let out='%PDF-1.4\n',xref='xref\n0 '+objs.length+'\n0000000000 65535 f \n';
 for(let i=1;i<objs.length;i++){
  xref+=String(out.length).padStart(10,'0')+' 00000 n \n';
  out+=i+' 0 obj\n'+objs[i]+'\nendobj\n';
 }
 return out+xref+'trailer\n<< /Size '+objs.length+' /Root 1 0 R >>\nstartxref\n'+out.length+'\n%%EOF\n';
}
function pdfName(p){return (p.name.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')||'Portfolio')+'-Resume.pdf'}
function pdfButton(p,content){
 if(!p.prefs.showPDF||!content)return '';
 return '<a class="btn pdf" download="'+E(pdfName(p))+'" href="data:application/pdf;base64,'+btoa(content)+'">'+icon('save')+E(p.prefs.pdf)+'</a>';
}
function contributions(i,l,cv){
 const nums=activityNumbers(i.counts);if(!nums.length)return '';
 if(cv)return '<p>'+E(l.week)+' · '+nums.join(', ')+'</p>';
 const max=Math.max(1,...nums);
 return `<figure class="activity"><figcaption>${E(l.week)}</figcaption>
 <div class="columns" role="img" aria-label="${E(l.week)} · ${nums.join(', ')}">${nums.map((x,j)=>`<i title="${j+1} · ${x}" style="height:${Math.max(1,Math.round(x*100/max))}%"></i>`).join('')}</div>
 <details><summary>${E(l.week)} · ${nums.reduce((a,b)=>a+b,0)}</summary><p>${nums.join(', ')}</p></details></figure>`;
}
function tagsOf(i){return (i.tags||'').split(',').map(t=>t.trim()).filter(Boolean)}
function entry(i,s,k,cv,l,classes=''){
 const isCard=['cards','gallery'].includes(s.layout);
 const symbol=({education:'school',projects:'code',experience:'case',certificates:'medal',awards:'medal',documents:'folder',coding:'terminal',activity:'chart',contact:'mail'})[s.type]||'paper';
 const auto=!i.icon||i.icon==='auto';
 let visual=auto&&s.layout==='timeline'?'':auto&&isCard?illustration(k):'<span class="tile">'+(i.icon==='custom'?E(i.symbol||i.title.slice(0,2)):icon(auto?symbol:i.icon,24))+'</span>';
 if(i.icon==='none'||s.layout==='text'&&auto)visual='';
 if(i.cover)visual='<img loading="lazy" class="cover" alt="'+E(i.alt||i.title)+'" src="'+E(i.cover)+'">';
 if(cv)visual='';
 const meta=i.date?'<span class="date">'+E(i.date)+'</span>':'';
 const tags=tagsOf(i).map(t=>'<span>'+E(t)+'</span>').join('');
 const links=link(i.url,cv?i.url:i.caption||l.link)+link(i.demo,cv?i.demo:i.demoText||l.demo);
 const more=i.extra.map(f=>'<div><strong>'+E(f.label)+'</strong> '+E(f.value)+'</div>').join('');
 return `<article class="${classes}${i.cover&&!cv?' hasCover':''}">${visual}<div class="words"><div class="pair"><h3>${E(i.title)}</h3>${meta}</div>
 ${i.sub?'<div class="sub">'+E(i.sub)+'</div>':''}${i.text?'<p>'+E(i.text)+'</p>':''}
 ${more?'<div class="facts">'+more+'</div>':''}${contributions(i,l,cv)}
 ${tags?'<div class="tags">'+tags+'</div>':''}${links?'<div class="links">'+links+'</div>':''}</div>
 </article>`;
}
function renderSection(s,i,l){
 const keys=s.filter?[...new Set(s.items.flatMap(tagsOf))].slice(0,12):[];
 const filters=keys.length?`<div class="filters" role="group" aria-label="${E(s.title)}">${[l.all,...keys].map((key,n)=>`<label><input type="radio" name="filters-${i}" value="${n}" ${n===0?'checked':''}><span>${E(key)}</span></label>`).join('')}</div>`:'';
 const layout=({list:'rows',cards:'cards',gallery:'cards gallery',timeline:'rows timeline',text:'rows prose'})[s.layout];
 const entries=s.items.map((item,k)=>{
  const tags=tagsOf(item);
  const classes=keys.map((key,n)=>tags.includes(key)?'match'+(n+1):'').join(' ');
  return entry(item,s,k,false,l,classes);
 }).join('');
 return `<section id="section-${i}" class="block">
 <div class="heading"><h2>${l.sectionIcon?burst:''}${E(s.title)}</h2></div>
 ${s.summary?'<p class="summary">'+E(s.summary)+'</p>':''}
 ${filters}<div class="${layout}">${entries}</div></section>`;
}
function resume(data,downloadLink){
 const p=cvData(data),l=p.prefs;
 return `<aside id="resume" aria-label="${E(l.cv)}"><div class="paper"><div class="resumeBar">
 <a class="btn" href="#home">${icon('x')}${E(l.close)}</a>
 ${downloadLink||'<span>'+E(l.print)+'</span>'}
 </div><div class="cv"><h1>${E(p.name)}</h1><div>${E([p.role,p.label].filter(Boolean).join(' · '))}</div>
 <div class="links">${p.links.map(l=>link(l.url,l.url)).join('')}</div>
 <p>${E(p.bio)}</p>
 ${p.sections.map(s=>`<section><h2>${E(s.title)}</h2>${s.summary?'<p>'+E(s.summary)+'</p>':''}${s.items.map((i,k)=>entry(i,s,k,true,l)).join('')}</section>`).join('')}
 </div></div></aside>`;
}
function render(p,pdf){
 const l=p.prefs;
 const mark=p.mark||p.name.trim().split(/\s+/).slice(0,2).map(n=>Array.from(n)[0]).join('').toUpperCase();
 const dot=l.dot?'<b>.</b>':'';
 const logo=l.logo?`<a class="logo" aria-label="${E(l.home)}" href="#home">${E(mark)}${dot}</a>`:'<span></span>';
 const nav=[['home',l.home],...p.sections.flatMap((s,i)=>s.nav!==false?[['section-'+i,s.navTitle||s.title]]:[])];
 const navlink=([id,title])=>`<a href="#${id}">${E(title)}</a>`;
 let width=0,visibleCount=0;
 for(const [,label] of nav){
  const units=Array.from(label).reduce((sum,c)=>sum+(/[^\u0000-\u00ff]/.test(c)?2:/[A-Z]/.test(c)?1.3:1),0);
  if(width+units>40||visibleCount>=4)break;
  width+=units;visibleCount++;
 }
 const fullMenu=l.nav&&nav.length>visibleCount;
 const sheet=l.nav?`<aside id="menu" class="sheet" aria-label="${E(l.menu)}"><div class="menuContent">
  <div class="menuBar"><strong>${E(l.menu)}</strong><a href="#home" class="round" aria-label="${E(l.close)}">${icon('x')}</a></div>
  ${nav.map(navlink).join('')}</div></aside>`:'';
 const navButton=l.nav?`<a class="round menuBtn ${fullMenu?'':'compactOnly'}" href="#menu" aria-label="${E(l.menu)}">${icon('menu')}</a>`:'';
 const themeButton=l.allowTheme?`<label class="mode round" title="${E(l.mode)}"><input type="checkbox" aria-label="${E(l.mode)}">${icon('moon',19)}${icon('sun',20)}</label>`:'';
 const names=p.name.trim().split(/\s+/),last=names.pop();
 const short=names.length===1&&last.length<=10&&names[0].length<=10;
 const name=short&&p.art!=='none'?E(names[0])+'<br>'+E(last):E(p.name);
 const downloadLink=pdfButton(p,pdf);
 const cvButton=l.showCV||(l.showPDF&&!downloadLink)?`<a class="btn solid" href="#resume">${icon('paper')}${E(l.cv)}</a>`:'';
 const jumps=p.sections.map((s,i)=>s.jump?'<a class="btn" href="#section-'+i+'">'+E(s.jump)+'</a>':'').join('');
 const contacts=p.links.filter(x=>x.button).map(x=>link(x.url,x.title)).join('');
 const textlinks=p.links.filter(x=>!x.button).map(x=>link(x.url,x.title)).join('');
 const cvEnabled=l.showCV||l.showPDF;
 const classes=[cvEnabled?'withResume':'withoutResume',p.dark?'night':'day',p.face,'shape-'+l.shape,'size-'+l.size,'art-'+l.align,'photo-'+l.photoShape,l.density,l.showGrid?'':'plainArt'].join(' ');
 const intro=p.label?'<div class="kicker">'+E(p.label)+'</div>':'';
 const badge=l.available&&l.badge?'<span class="availability">'+E(l.badge)+'</span>':'';
 const art=p.art==='photo'?`<img class="photo" src="${E(p.photo)}" alt="${E(p.name)}">`:'<div class="form"></div>';
 return `<div class="site ${classes}" style="--accent:${accentColor(p)};--hue:${hueAngle(p)}" id="home">
 ${l.nav||l.logo||l.allowTheme?`<header><div class="wrap bar publicBar">${logo}
 ${l.nav?'<nav aria-label="'+E(l.menu)+'">'+nav.slice(0,visibleCount).map(navlink).join('')+'</nav>':''}
 <div class="toolbar">${themeButton}${navButton}</div>
 </div></header>`:''}
 <main class="wrap" id="main">
 <div class="hero ${p.art==='none'?'noArt':''}"><div class="copy">
 ${intro||badge?'<div class="introTop">'+intro+badge+'</div>':''}
 <h1 class="${p.name.length>18||last.length>8?'smaller':''}">${name}${dot}</h1>
 ${p.role?'<div class="role">'+E(p.role)+'</div>':''}
 ${p.bio?'<p class="bio">'+E(p.bio)+'</p>':''}
 <div class="cta">${cvButton}${downloadLink}${jumps}${contacts}</div>
 ${textlinks?'<div class="links">'+textlinks+'</div>':''}
 </div>${p.art==='none'?'':'<div class="art"><i></i><i></i><i></i><i></i>'+art+'</div>'}</div>
 ${p.sections.map((s,i)=>renderSection(s,i,l)).join('')}
 ${p.links.length&&l.contactBar?'<section class="contactBar"><h2>'+E(l.contactTitle)+'</h2><div class="links">'+p.links.map(x=>link(x.url,x.title)).join('')+'</div></section>':''}
 </main>
 ${l.footerOn?`<footer class="wrap">${logo}<span>${E(p.footer||p.name)}</span><a href="#home">${E(l.back)}</a></footer>`:''}
 ${sheet}
 ${cvEnabled?resume(p,downloadLink):''}</div>`;
}

function publicHTML(profile,pdf=profile.prefs.showPDF?makePDF(profile):''){
 const p=profile;
 const summary=[p.role,p.bio].filter(Boolean).join(' · ').replace(/\s+/g,' ');
 const excerpt=Array.from(summary);
 const description=excerpt.length>170?excerpt.slice(0,165).join('')+'…':summary;
 const pageCSS=commonCSS.split('\n').filter(line=>!line.startsWith('/* artwork ')||line.startsWith('/* artwork '+p.art+' */')).join('\n');
 return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><meta name="description" content="${E(description||p.name)}"><link rel="icon" href="data:,">
<title>${E(p.prefs.tabTitle||[p.name,p.role].filter(Boolean).join(' — '))}</title>
<style>${pageCSS}</style></head><body>
${render(p,pdf)}
</body></html>`;
}



// A single versioned profile file carries the sections, design and new photographs.
function unpack(profileFile,sectionsFile,designFile){
 const {studio,...profile}=profileFile;
 if(studio)assert(studio.version===4,'Use a V4 editor export.');
 const sections=studio?studio.sections:sectionsFile?.sections;
 const design=studio?studio.design:designFile;
 const images=studio?.images||{};
 assert(Array.isArray(sections)&&design&&typeof design==='object','Incomplete portfolio data.');
 assert(typeof images==='object'&&!Array.isArray(images),'Invalid picture collection.');
 validatePublic([profile,sections,design]);
 for(const [key,src] of Object.entries(images)){
  assert(/^photo_[A-Za-z0-9_]{1,48}$/.test(key),'Unsupported media name.');
  checkImage(src);
 }
 if(!Array.isArray(profile.links))profile.links=[];
 if(!design.labels)design.labels={};
 for(const s of sections)if(!Array.isArray(s.entries))s.entries=[];
 return {profile,sections,design,images};
}
function checkImage(url){
 const prefix='data:image/jpeg;base64,';
 assert(typeof url==='string'&&url.startsWith(prefix+'/9j/')&&url.length<=1250000,'Choose a smaller JPG, PNG or WebP.');
 const payload=url.slice(prefix.length);
 assert(payload.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(payload),'Invalid image encoding.');
 const binary=atob(payload);
 assert(binary.length>30&&binary.endsWith('\xff\xd9'),'Image is incomplete. Choose it again.');
}
function findMedia(state){
 return [...new Set([state.profile.photo,...state.sections.flatMap(s=>(s.entries||[]).map(i=>i.cover))].filter(Boolean))];
}
function pack(state){
 const media={};
 for(const key of findMedia(state))if(Object.hasOwn(state.images,key))media[key]=state.images[key];
 const result=JSON.stringify({...state.profile,studio:{version:4,sections:state.sections,design:state.design,images:media}},null,2)+'\n';
 assert(new TextEncoder().encode(result).length<=11*limit,'Keep the update under 11 MB. Remove some large cover images.');
 return result;
}
function checkState(state){
 const p=normalize(state.profile,{sections:state.sections},state.design);
 let total=0;
 if(p.photo)total+=p.photo.length;
 for(const s of p.sections)for(const item of s.items)total+=item.cover.length;
 assert(total<=14*limit,'Too many images. Use fewer or smaller covers.');
 return p;
}


 return {normalize,makePDF,pdfName,publicHTML,safeLink,E,icon,iconList,types,layouts,themes,labelDefaults,activityNumbers,unpack,pack,checkImage,checkState,findMedia};
}

const {normalize,makePDF,publicHTML,safeLink,unpack,checkImage,checkState,findMedia}=portfolioTools(commonCSS,resolvePicture,assert,process.env.GITHUB_REPOSITORY||'');

const legacy=Object.create(null);
let activeImages={};
const originalPhotos=new Map();
function resolvePicture(key){
 if(!key)return '';
 if(/^photo_[A-Za-z0-9_]{1,48}$/.test(key)){
   const url=activeImages[key];
   checkImage(url);
   return url;
 }
 if(originalPhotos.has(key))return originalPhotos.get(key);
 const src=legacyPicture(key);
 originalPhotos.set(key,src);
 return src;
}
// Test the same renderer, including visibility, blank sections and link validation.
function testBuild(){
 const example={name:'Test Student',bio:'Text & <examples>',showPDF:true};
 const seed={sections:[
  {kind:'projects',layout:'gallery',title:'Work',filter:true,entries:[
   {title:'Public sample',tags:'Data, Web',url:'https://example.org'},
   {title:'Omitted item',hideFromSite:true},{title:'Website only',omitFromCV:true,tags:'Web'}
  ]},
  {kind:'custom',title:'Empty sample',entries:[]},
  {title:'Omitted section',hideFromSite:true,entries:[{title:'Omitted text'}]}
 ]};
 const p=normalize(example,seed,{}),html=publicHTML(p);
 assert(html.includes('Text &amp; &lt;examples&gt;'));
 assert(html.includes('Website only')&&!html.includes('Omitted')&&!html.includes('Empty sample'));
 assert(html.includes('filters-0')&&html.includes('match2'));
 assert(!html.includes('<script')&&!html.includes('data-act='));
 assert(!html.split('id="resume"').pop().includes('Website only'));
 const trial=makePDF(p);
 assert(trial.startsWith('%PDF-')&&trial.includes('/Pages /Count 1 '));
 assert(trial.includes('/Subtype /Link')&&!trial.includes('/JavaScript'));
 assert(!trial.includes(Buffer.from('Website only').toString('hex')));
 const long=normalize(example,{sections:[{title:'Work',entries:Array.from({length:22},(_,i)=>({title:'Work '+i,description:'Sentence. '.repeat(30)}))}]},{});
 const many=makePDF(long);
 assert(!many.includes('/Pages /Count 1 ')&&many.includes(Buffer.from('Work 21').toString('hex')));
 assert.equal(makePDF({...p,name:'हिन्दी'}),'');
 assert.equal(safeLink('javascript:void(0)'),'');
 assert.throws(()=>normalize({...example,files:[]},seed,{}));
 assert.throws(()=>normalize({...example,art:'photo',photo:'../anything'},seed,{}));
 assert.throws(()=>normalize(example,seed,{accent:'broken'}));
 console.log('Portfolio self-checks passed.');
}
testBuild();

// The editor is emitted as separate static assets. No password, no API key.
const sourceKeys={"profile": {"name": true, "mark": true, "label": true, "role": true, "bio": true, "available": true, "badge": true, "art": true, "photo": true, "links": {"title": true, "url": true, "button": true, "omitFromCV": true, "hideFromSite": true}, "footer": true, "showCV": true, "showPDF": true, "cvTitle": true, "resumeBio": true, "cvBio": true}, "sections": {"sections": {"title": true, "kind": true, "layout": true, "entries": {"title": true, "sub": true, "period": true, "description": true, "tags": true, "url": true, "caption": true, "demo": true, "demoText": true, "icon": true, "symbol": true, "cover": true, "alt": true, "counts": true, "extra": {"label": true, "value": true}, "omitFromCV": true, "hideFromSite": true}, "summary": true, "navTitle": true, "jump": true, "filter": true, "omitFromMenu": true, "omitFromCV": true, "hideFromSite": true}}, "design": {"tabTitle": true, "dark": true, "allowTheme": true, "contactBar": true, "theme": true, "accent": true, "face": true, "align": true, "size": true, "density": true, "shape": true, "photoShape": true, "nav": true, "logo": true, "dot": true, "sectionIcon": true, "showGrid": true, "footerOn": true, "labels": {"home": true, "cv": true, "pdf": true, "back": true, "close": true, "print": true, "link": true, "demo": true, "all": true, "week": true, "menu": true, "contactTitle": true, "mode": true}}};
const editorStyles="*{box-sizing:border-box}\n:root{font:16px/1.45 'DM Sans',Arial,sans-serif;--ink:#191b1b;--sub:#5f6362;--line:#e0e2df;--accent:#f1501b;--fog:#f4f5f3;--pale:#fff1e9;--green:#166348;color:var(--ink);background:var(--fog);overflow-wrap:anywhere}\nbody,h1,h2,h3,p{margin:0}body{min-height:100dvh}\nbutton,a,label.pick{font:inherit;cursor:pointer;touch-action:manipulation;color:var(--ink);font-size:.94rem;font-weight:700;display:inline-flex;align-items:center;justify-content:center;background:white;gap:8px;border:1px solid var(--line);border-radius:11px;min-height:44px;padding:9px 15px;line-height:1.28;text-decoration:none;text-align:center}\nbutton:disabled{opacity:.4;cursor:auto}\nbutton:not(:disabled):hover,a:hover,label.pick:hover{border-color:#979c99}\na:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,summary:focus-visible,.pick:focus-within{outline:3px solid #2976da;outline-offset:2px}\nh1,h2,h3{letter-spacing:-.043em;line-height:1.15}h1{font-size:2rem}h2{font-size:1.42rem}h3{font-size:1.12rem}\np,.hint,.note,small{font-size:.91rem;color:var(--sub);line-height:1.46}\nheader,.spread,.bar,.brand,.controls,.previewBar,.segment,.stackRow,.row{display:flex;align-items:center;gap:10px}\nheader,.spread,.bar,.previewBar{justify-content:space-between}\nheader{padding:14px 24px;position:sticky;top:0;background:#fff;border-bottom:1px solid var(--line);z-index:8;min-height:76px}\n.brand{letter-spacing:-.04em;font-size:1.18rem;line-height:1.15}\n.brandIcon{display:grid;place-items:center;width:39px;height:39px;background:var(--accent);border-radius:13px;flex:none}\n.brandIcon svg{width:31px;height:31px}\n#status{display:block;margin-top:3px;font-size:.81rem;letter-spacing:0;color:var(--sub)}\n#status.good{color:var(--green)}.controls{gap:9px}\n.primary,a.primary{background:var(--ink);border-color:var(--ink);color:white;font-weight:700}\n.primary:not(:disabled):hover{background:#373b3a}\n.circle{padding:0;min-width:44px;height:44px;font-size:1.5rem;border-radius:50%;flex:none}\nsvg{flex:none;display:block}\n#notice,.bar{padding:12px 24px;color:#77320e;background:#fff1da;border-bottom:1px solid #ebd8bb;font-size:.94rem}\n#notice{position:sticky;top:76px;z-index:6}\n.bar{background:#e9f5ef;color:var(--green);flex-wrap:wrap}\nmain{display:grid;grid-template-columns:102px minmax(375px,465px) minmax(0,1fr);align-items:start}\nnav{position:sticky;top:76px;height:calc(100dvh - 76px);padding:18px 8px;border-right:1px solid var(--line);display:flex;flex-direction:column;gap:10px;background:#fff;overflow:auto}\nnav button{border:0;flex-direction:column;gap:5px;font-size:.88rem;color:#575e5d;padding:12px 4px;min-height:66px}\nnav [aria-current],.activeTab{background:var(--pale);color:#a5330a}\n#formArea{border-right:1px solid var(--line);background:#fcfcfb;min-height:calc(100dvh - 76px);min-width:0}\n#form{max-width:660px;margin:auto;padding:27px 23px 64px}\n.top{margin-bottom:20px}.top p{margin-top:8px}.top .spread{flex-wrap:wrap}\n.card,.listBox,details{padding:18px;border:1px solid var(--line);border-radius:17px;background:#fff;box-shadow:0 2px 3px #213b2b04;margin-bottom:14px;min-width:0}\n.card>h3:first-child{margin-bottom:15px}\n.card .card,.card details,details details{margin-top:14px;padding:13px;box-shadow:none;border-radius:12px}\n.card>:last-child,details>:last-child{margin-bottom:0}\n.field{display:block;margin:0 0 16px;font-size:.93rem;font-weight:700;min-width:0}\n.field em{font-weight:400;font-style:normal;color:#666}.field small{font-weight:400;display:block;margin-top:5px}\ninput:not([type=checkbox],[type=file]),textarea,select{display:block;min-width:0;width:100%;border:1px solid #d7dad7;background:#fff;color:#171918;border-radius:10px;min-height:46px;margin-top:6px;padding:11px 12px;font:400 1rem/1.38 'DM Sans',Arial,sans-serif}\ntextarea{resize:vertical;min-height:102px}\ninput[type=color]{padding:5px!important;cursor:pointer}\nselect{appearance:none;padding-right:28px;background:linear-gradient(45deg,transparent 50%,#333 50%) calc(100% - 18px) 51%/5px 5px no-repeat,linear-gradient(135deg,#333 50%,transparent 50%) calc(100% - 13px) 51%/5px 5px no-repeat}\n.toggle{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:49px;padding:8px 0;font-size:.95rem;font-weight:600;cursor:pointer}\n.toggle+.toggle{border-top:1px solid #eee}\n.toggle+label.field{margin-top:12px}\n.toggle input{appearance:none;margin:0;flex:none;width:44px;height:26px;background:#ccd0cd;border-radius:100px;padding:3px;cursor:pointer}\n.toggle input:checked{background:#242928}\n.toggle input:before{content:\"\";display:block;background:#fff;width:20px;height:20px;border-radius:50%;box-shadow:0 1px 2px #0002}\n.toggle input:checked:before{transform:translateX(18px)}\n.portrait{display:flex;align-items:center;gap:17px;margin-bottom:18px}\n.portrait img,.placeholder{height:90px;width:90px;object-fit:cover;background:var(--pale);border-radius:16px;flex:none}\n.placeholder{display:grid;place-items:center;font-weight:700;font-size:1.75rem;letter-spacing:-.04em;color:#ac340b}\n.portrait .row{margin-top:7px;gap:8px;flex-wrap:wrap}\n.pick{position:relative;overflow:hidden}\n.pick input{position:absolute;inset:0;opacity:0;font-size:16px;cursor:pointer;width:100%;height:100%}\n.plain,.back,.danger{background:transparent;border:0;padding:7px;color:var(--sub)}\n.danger{color:#a82614}.back{padding:0;margin-bottom:10px;font-size:.93rem}\nsummary{font-weight:700;cursor:pointer;letter-spacing:-.025em;min-height:32px;line-height:32px}\ndetails[open]>summary{margin-bottom:13px}\n.listBox{padding:4px 13px}\n.stackRow{width:100%;justify-content:space-between;border:0;border-radius:0;padding:14px 0;min-height:66px;text-align:left;min-width:0;line-height:1.28}\n.stackRow+.stackRow{border-top:1px solid var(--line)}\n.stackRow span.copy{flex:1;min-width:0}\n.stackRow b{display:block;font-size:1rem;letter-spacing:-.024em}\n.stackRow small{display:block;color:var(--sub);font-weight:400;margin-top:3px}\n.stackRow:hover{color:#be3907}\n.tile{width:39px;height:39px;color:#b13e12;background:var(--pale);border-radius:11px;display:grid;place-items:center;flex:none}\n.minihead{font-weight:700;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:45px;margin:16px 0 8px}\n.foot{margin-top:15px;padding-top:12px;border-top:1px solid var(--line);display:flex;gap:8px;align-items:center}\n.foot button{min-width:45px;padding:8px}.foot .danger{margin-left:auto}\n.wide{width:100%}.row{flex-wrap:wrap}.pad{margin-top:12px}\n#preview{position:sticky;top:76px;height:calc(100dvh - 76px);display:flex;gap:13px;flex-direction:column;padding:20px 4% 15px;min-width:0}\n.previewBar strong{font-size:.94rem}\n.segment{gap:0;padding:3px;border:1px solid var(--line);border-radius:12px;background:#e9ebe8}\n.segment button{min-height:34px;border-radius:9px;font-size:.87rem;border:0;color:#5e6360;background:none;padding:5px 14px}\n.segment .active{background:#fff;box-shadow:0 1px 4px #0001;color:var(--ink)}\n#stage{flex:1;min-height:0;min-width:0;position:relative;overflow:hidden;border-radius:18px;box-shadow:0 10px 36px #202a2612,0 0 0 1px #dde1dc;background:white;margin:auto;width:100%}\n#stage.phone{max-width:399px}\niframe{border:0;position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:top left;background:white}\n#previewNote{text-align:center;font-size:.83rem}\n#closePreview,nav .previewOnly{display:none}\n#modal{border:1px solid var(--line);border-radius:21px;padding:22px;background:white;width:min(93vw,455px);max-height:88dvh;box-shadow:0 20px 80px #0002;color:var(--ink)}\n#modal::backdrop{background:#16191991}\n#modal p{margin:12px 0}\n#modal .wide{margin-top:10px;min-height:48px}\n.callout{background:var(--pale);border-radius:12px;padding:14px;margin:15px 0;color:#72290a;font-size:.94rem}\n.callout code{font-size:.92rem}\n.help{padding:8px 3px}\n.help strong{color:var(--ink)}\n#body a[href]:hover{text-decoration:underline;text-underline-offset:4px}\n[hidden]{display:none!important}\n@media(max-width:1020px){\n main{grid-template-columns:85px 380px minmax(0,1fr)}\n #form{padding-inline:16px}\n}\n@media(max-width:840px){\n header{padding:10px 15px;min-height:66px}\n .brandIcon{height:34px;width:34px;border-radius:10px}\n .brandIcon svg{width:26px}\n .brand{font-size:1.05rem;gap:8px}\n .controls{gap:7px}#save{padding:9px 13px;min-height:42px;font-size:.91rem}\n #undo{min-width:37px;height:37px;font-size:1.35rem}\n #status{font-size:.77rem}\n main{display:block}\n #formArea{border:0;min-height:calc(100dvh - 66px)}\n #form{padding:23px 16px calc(104px + env(safe-area-inset-bottom))}\n nav{position:fixed;left:0;bottom:0;top:auto;width:100%;height:auto;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));z-index:9;border:0;border-top:1px solid var(--line);gap:0;padding:5px 6px calc(6px + env(safe-area-inset-bottom))}\n nav button,nav .previewOnly{display:flex;font-size:.8rem;min-height:60px;padding:7px 1px;gap:4px}\n h1{font-size:1.85rem}\n .bar{padding:10px 15px;gap:7px;font-size:.89rem}\n #notice{top:66px;padding:10px 14px;font-size:.88rem}\n #preview{display:none;position:static;height:calc(100dvh - 146px - env(safe-area-inset-bottom));padding:8px 10px;gap:9px}\n body.showPreview #formArea{display:none}\n body.showPreview #preview{display:flex}\n #closePreview{display:flex;padding:5px 10px;min-height:38px}\n .previewBar strong{font-size:.86rem}\n .segment button{padding:5px 10px}\n .card,details{padding:16px}\n .portrait img,.placeholder{width:78px;height:78px}.portrait{gap:13px}\n}\n@media(max-width:390px){\n .brandIcon{display:none}\n .portrait .row{gap:0}\n .card,details{padding:13px}\n #form{padding-inline:12px}\n .pick{padding-inline:10px!important}\n}\n@media(max-width:345px){\n .brand{font-size:.95rem}#status{font-size:.73rem}\n header{padding-inline:9px}\n .previewBar strong{display:none}\n nav button{font-size:.74rem}\n}\n";
const editorHTML="<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://raw.githubusercontent.com; img-src data: blob:; frame-src 'self' blob:; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'\">\n<meta name=\"referrer\" content=\"no-referrer\"><meta name=\"robots\" content=\"noindex,nofollow,noarchive\">\n<meta name=\"theme-color\" content=\"#fafaf9\"><title>Portfolio Studio</title>\n<link rel=\"icon\" href=\"data:,\"><link rel=\"stylesheet\" href=\"studio.css\">\n<script src=\"studio.js?v=4.1\" defer></script>\n</head>\n<body>\n<header><div class=\"brand\"><span class=\"brandIcon\"><svg viewBox=\"0 0 32 32\" fill=\"none\" stroke=\"white\" stroke-width=\"3\" stroke-linejoin=\"round\"><path d=\"m4 12 12-7 12 7-12 7zM4 18l12 7 12-7\"/></svg></span><div><b>Portfolio Studio</b><span id=\"status\" role=\"status\">Loading portfolio…</span></div></div>\n<div class=\"controls\"><button id=\"undo\" class=\"circle\" title=\"Undo\" aria-label=\"Undo\" disabled>↶</button><button id=\"save\" class=\"primary\" disabled>Save update</button></div></header>\n<div id=\"notice\" role=\"alert\" hidden></div>\n<div id=\"resumeDraft\" class=\"bar\" hidden></div>\n<main>\n <nav id=\"tabs\" aria-label=\"Editor\"></nav>\n <section id=\"formArea\"><div id=\"form\"><h1>Loading…</h1><noscript>JavaScript is required for this editor. The public portfolio works without it.</noscript></div></section>\n <section id=\"preview\"><div class=\"previewBar\"><strong>Live preview</strong><div class=\"segment\"><button id=\"narrow\" aria-label=\"Phone preview\">Phone</button><button id=\"wide\" aria-label=\"Desktop preview\" class=\"active\">Desktop</button></div><button id=\"closePreview\">Edit</button></div>\n <div id=\"stage\"><iframe title=\"Draft portfolio\" sandbox=\"allow-downloads\" referrerpolicy=\"no-referrer\"></iframe></div>\n <div class=\"note\" id=\"previewNote\">Preview only · Changes stay on this device until you commit them on GitHub.</div></section>\n</main>\n<dialog id=\"modal\" aria-labelledby=\"dialogTitle\"><div class=\"spread\"><h2 id=\"dialogTitle\"></h2><button type=\"button\" id=\"close\" class=\"circle\" aria-label=\"Close dialog\">×</button></div><div id=\"body\"></div></dialog>\n</body></html>\n";

// This editor only changes a local draft. All writes to the real site are made
// by the owner in GitHub's own upload screen. Never ask for credentials.
async function studio(){
 const $=q=>document.querySelector(q);
 const message=(v='')=>{$('#notice').textContent=v;$('#notice').hidden=!v};
 const ensure=(ok,msg)=>{if(!ok)throw Error(msg)};
 const loading=async url=>{
  const r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
  ensure(r.ok,'Could not read portfolio data. Check your connection and refresh.');
  return r.json();
 };
 const status=(t,ok=false)=>{$('#status').textContent=t;$('#status').classList.toggle('good',ok)};
 try{
 const src=await loading('./data.json');
 const {repo,sha,branch,legacy,commonCSS}=src;
 let state=src.state;
 const raw=repo&&sha?'https://raw.githubusercontent.com/'+repo+'/'+sha+'/':'';
 const base=repo?'https://github.com/'+repo:'';
 const upload=base+'/upload/'+encodeURIComponent(branch);
 function photo(k){
  if(!k)return '';
  const url=Object.hasOwn(state.images,k)?state.images[k]:Object.hasOwn(legacy,k)?legacy[k]:'';
  ensure(url,'Choose the photo or cover again. A file is missing.');
  return url;
 }
 const {checkState,unpack,pack,publicHTML,makePDF,pdfName,findMedia,types,layouts,iconList,labelDefaults,E,icon}=portfolioTools(commonCSS,photo,ensure,repo);
 delete types.documents;
 if(!state){
  status('Loading from GitHub…');
  ensure(raw,'Hidden records require the online version of the editor.');
  const get=t=>loading(raw+'portfolio-'+t+'.json');
  const p=await get('profile');
  state=p.studio?unpack(p):unpack(p,await get('sections'),await get('design'));
  if(src.warning){state.profile.photo='';state.profile.art='auto'}
 }
 state.images||={};
 state.profile.links||=[];
 state.design.labels||={};
 state.sections.forEach(s=>s.entries||=[]);
 // A hidden V3 cover (or an avatar temporarily replaced by artwork) may be
 // absent from the public page. Load only an explicit public image path.
 if(raw){
  for(const key of findMedia(state)){
   if(Object.hasOwn(legacy,key)||Object.hasOwn(state.images,key))continue;
   const file=String(key).replace(/^\/+/, '');
   if(!/^(?:portfolio-images\/(?:[^/\\?#]+\/)*[^/\\?#]+\.(?:jpe?g|webp|png)|profile\.jpe?g)$/i.test(file)||file.split('/').some(n=>n.startsWith('.')))continue;
   const paths=[file];if(/^portfolio-images\/profile\.jpe?g$/i.test(file))paths.push('profile.jpeg','profile.jpg');
   for(const path of paths)try{
    const r=await fetch(raw+path.split('/').map(encodeURIComponent).join('/'),{credentials:'omit',referrerPolicy:'no-referrer'});
    if(!r.ok)continue;
    const b=await r.blob();
    if(!/^image\/(jpg|jpeg|webp|png)$/i.test(b.type)||b.size>3*1024*1024)continue;
    legacy[key]=await new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result);f.onerror=reject;f.readAsDataURL(b)});
    break;
   }catch{}
  }
 }
 const initial=structuredClone(state);
 const phone=window.matchMedia('(max-width:840px)');
 let tab='Profile',section=-1,entry=-1,previewPhone=phone.matches,dirty=false,awaiting=false;
 let snapshot=[],lastEdit='',fieldId=0,actionId=0,actions={},inputs={},timer=0,renderJob=0;
 let db=null,revision=sha||'local',draftKey='draft:'+repo+':'+location.pathname,restore=null;
 const form=$('#form'),nav=$('#tabs'),modal=$('#modal'),frame=$('iframe');
 function openDb(){
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open('portfolio-studio-v4',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('drafts');
   req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Storage busy'));
   req.onsuccess=()=>resolve(req.result);
  })
 }
 function store(operation,data){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('drafts',operation==='get'?'readonly':'readwrite'),os=tx.objectStore('drafts');
   const r=operation==='put'?os.put(data,draftKey):os[operation](draftKey);
   tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });
 }
 function cleanImages(){
  const used=new Set(findMedia(state));
  for(const k of Object.keys(state.images))if(!used.has(k))delete state.images[k];
 }
 let generation=0;
 async function persist(){
  if(!dirty||awaiting)return;
  const g=++generation;
  try{
   if(!db)throw Error('Unavailable');
   await store('put',{revision,data:state});
   if(g===generation)status('Draft on device',true);
  }catch{status('Draft in this tab only');}
 }
 function change(){
  dirty=true;generation++;
  if(restore){restore=null;$('#resumeDraft').hidden=true}
  status('Editing draft');$('#undo').disabled=!snapshot.length;
  clearTimeout(timer);timer=setTimeout(persist,380);
  clearTimeout(renderJob);renderJob=setTimeout(review,320);
 }
 function remember(group=''){
  if(group&&lastEdit===group)return;
  // Keep encoded pictures as shared immutable strings across undo snapshots.
  const {images,...rest}=state;
  snapshot.push({...structuredClone(rest),images:{...images}});
  if(snapshot.length>12)snapshot.shift();
  lastEdit=group;
 }
 function go(t=tab,s=-1,i=-1){
  tab=t;section=s;entry=i;lastEdit='';reviewingCV=false;$('#closePreview').textContent='Edit';$('#closePreview').style.display='';
  document.body.classList.remove('showPreview');draw();window.scrollTo(0,0);review();
 }
 function modify(fn,redraw=true){
  remember();fn();cleanImages();change();
  if(redraw)draw();
 }
 function warn(err){message(err?.message||'Could not update the draft.');}
 const modalShow=(title,html)=>{
  $('#dialogTitle').textContent=title;$('#body').innerHTML=html;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
 };
 $('#close').onclick=()=>modal.close();
 function confirmAction(title,body,fn){
  modalShow(title,'<p>'+E(body)+'</p><button class="primary wide" id="confirm">Confirm</button><button class="wide" id="cancel">Cancel</button>');
  $('#cancel').onclick=()=>modal.close();$('#confirm').onclick=()=>{modal.close();fn()};
 }
 function act(fn){actions[++actionId]=fn;return ' data-act="'+actionId+'"'}
 function btn(caption,fn,cls='',sym='',disabled=false){
  return '<button class="'+cls+'" '+(disabled?'disabled':'')+act(fn)+'>'+(sym?icon(sym):'')+E(caption)+'</button>';
 }
 function input(o,k,kind='',after){
  inputs[++fieldId]={o,k,kind,after};return ' data-field="'+fieldId+'"';
 }
 const msg=s=>s?'<small>'+E(s)+'</small>':'';
 function field(o,k,label,max=120,hint='',long=false,placeholder=''){
  const value=E(o[k]??'');
  const common=input(o,k)+' maxlength="'+max+'" placeholder="'+E(placeholder)+'"';
  return '<label class="field">'+E(label)+(long?'<textarea rows="3"'+common+'>'+value+'</textarea>':'<input type="text"'+common+' value="'+value+'">')+msg(hint)+'</label>';
 }
 function choice(o,k,label,opts,def){
  return '<label class="field">'+E(label)+'<select'+input(o,k,'choice')+'>'+Object.entries(opts).map(([v,l])=>'<option value="'+E(v)+'"'+((o[k]||def)===v?' selected':'')+'>'+E(l)+'</option>').join('')+'</select></label>';
 }
 const toggle=(o,k,l,def=false)=>'<label class="toggle">'+E(l)+'<input type="checkbox"'+input(o,k,'check')+((o[k]??def)?' checked':'')+'></label>';
 const head=(title,note='')=>'<div class="top"><h1>'+E(title)+'</h1>'+(note?'<p>'+E(note)+'</p>':'')+'</div>';
 const card=(title,inside)=>'<div class="card">'+(title?'<h3>'+E(title)+'</h3>':'')+inside+'</div>';
 const more=(title,inside,open=false)=>'<details'+(open?' open':'')+'><summary>'+E(title)+'</summary>'+inside+'</details>';
 const hint=t=>'<p class="hint">'+E(t)+'</p>';
 const ico=kind=>({projects:'code',focus:'layers',skills:'terminal',education:'school',certificates:'medal',experience:'case',coding:'terminal',about:'person',activity:'chart',contact:'mail',results:'paper',awards:'medal'}[kind]||'folder');
 function row(label,detail,sym,fn){
  return '<button class="stackRow"'+act(fn)+'><span class="tile">'+icon(sym,21)+'</span><span class="copy"><b>'+E(label)+'</b><small>'+E(detail)+'</small></span><span aria-hidden="true">›</span></button>';
 }
 function collection(list,drawItem){return list.length?'<div class="listBox">'+list.map(drawItem).join('')+'</div>':''}
 function order(arr,i,label,move,remove){
  const shift=n=>{
   modify(()=>{const el=arr.splice(i,1)[0];arr.splice(i+n,0,el)},false);if(move)move(i+n);else draw();
  };
  return '<div class="foot">'+btn('Up',()=>shift(-1),'','up',i===0)+btn('Down',()=>shift(1),'','down',i===arr.length-1)+btn('Delete',()=>confirmAction('Delete '+label+'?','This changes your draft. Undo is available until you close this page.',()=>{modify(()=>arr.splice(i,1),false);if(remove)remove();else draw()}),'danger','trash')+'</div>';
 }
 function visible(o){return toggle(o,'omitFromCV','Leave out of résumé & PDF')+toggle(o,'hideFromSite','Hide on public page')+hint('Hidden items stay in your public repository. Never enter private information.')}
 function pictureBox(o,k,label){
  let url='';
  try{url=photo(o[k])}catch{}
  const ph=state.profile.name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
  const pick='<label class="pick">'+icon('export',17)+(url?'Change photo':'Choose photo')+'<input aria-label="'+E(label)+'" type="file" accept="image/jpeg,image/png,image/webp"'+input(o,k,'image')+'></label>';
  const remove=!!o[k]?btn('Remove',()=>modify(()=>{o[k]='';if(k==='photo')o.art='auto'}),'danger'):'';
  return '<div class="portrait">'+(url?'<img src="'+E(url)+'" alt="">':'<span class="placeholder">'+(k==='photo'?E(ph):icon('folder',29))+'</span>')+'<div><b>'+E(label)+'</b><div class="row">'+pick+remove+'</div></div></div>';
 }
 const artOpts={auto:'My photo or default artwork',sculpture:'3D knot',bloom:'3D rosette',orbit:'3D orbit',none:'Text only',photo:'My photo'};
 function profileUI(){
  const p=state.profile;
  return head('Profile','Add your photo and the details visitors see first.')+
   (src.warning&&!p.photo?'<div class="callout">'+E(src.warning)+'</div>':'')+
   card('',pictureBox(p,'photo','Profile photo')+choice(p,'art','Show on homepage',artOpts,'auto')+choice(state.design,'photoShape','Photo shape',{soft:'Rounded',circle:'Circle',square:'Square'},'soft')+hint('Public images only. JPG, PNG or WebP. Photos are resized on your device.'))+
   card('Introduction',field(p,'name','Full name',70)+field(p,'role','Headline',110)+field(p,'label','Year or short label',60)+field(p,'bio','About me',1500,'',true)+toggle(p,'available','Show availability')+field(p,'badge','Availability text',60))+
   '<div class="minihead">Contact & social links'+btn('Add link',()=>{modify(()=>p.links.push({title:'',url:''}));focusNew('newLink')},'','plus',p.links.length>=16)+'</div>'+
   (p.links.length?p.links.map((x,i)=>'<div '+(i===p.links.length-1?'id="newLink"':'')+'>'+more(x.title||'New link',field(x,'title','Label',50)+field(x,'url','Web address or email',500,'Use https:// or a plain email address.')+toggle(x,'button','Show as button')+visible(x)+order(p.links,i,'link'),!x.title)+'</div>').join(''):hint('Add public links such as GitHub, LinkedIn or a work email.'))+
   '<div class="pad">'+more('Logo & footer',field(p,'mark','Logo letters',5,'Blank uses initials.')+field(p,'footer','Footer text'))+'</div>'+help();
 }
 function focusNew(id){
  const el=document.getElementById(id);
  if(!el)return;
  el.querySelector('input')?.focus();el.scrollIntoView({block:'center'});
 }
 const back=(label,fn)=>btn('‹  '+label,fn,'back');
 function sectionsUI(){
  const list=state.sections;
  if(section<0){
   return head('Sections','Select a section to edit its content, order or layout. Empty sections stay off the website.')+
    collection(list,(s,i)=>row(s.title||'Untitled',s.hideFromSite?'Hidden':s.entries.length?s.entries.length+' '+(s.entries.length===1?'item':'items')+' · '+(layouts[s.layout]||'List'):'Add first item',ico(s.kind),()=>go('Sections',i)))+
    btn('New section',()=>{modify(()=>list.push({title:'',kind:'custom',layout:'list',entries:[]}),false);go('Sections',list.length-1)},'wide','plus',list.length>=30)+help();
  }
  const s=list[section],arr=s.entries;
  if(entry>=0)return entryUI(s);
  return back('All sections',()=>go('Sections'))+head(s.title||'New section')+
   card('',field(s,'title','Section title',60)+choice(s,'kind','Content type',types,'custom')+choice(s,'layout','Layout',layouts,'list'))+
   '<div class="minihead">Items'+btn('Add item',()=>{modify(()=>arr.push({title:'',extra:[]}),false);go(tab,section,arr.length-1)},'primary','plus',arr.length>=60)+'</div>'+
   (arr.length?collection(arr,(i,n)=>row(i.title||'Untitled',i.hideFromSite?'Hidden':i.sub||i.period||'Edit details',ico(s.kind),()=>go(tab,section,n))):card('',hint('Tap Add item to show something here.')))+
   more('Intro, navigation & visibility',field(s,'summary','Section introduction',900,'',true)+field(s,'navTitle','Short menu label',36)+field(s,'jump','Shortcut button under your name',45)+toggle(s,'filter','Enable tag filters')+toggle(s,'omitFromMenu','Leave out of navigation')+visible(s))+
   card('Section order',order(list,section,'section and its items',n=>go(tab,n),()=>go(tab)));
 }
 function entryUI(s){
  const it=s.entries[entry];it.extra||=[];
  const caution=['certificates','results'].includes(s.kind)?'<div class="callout">Use a public score or certificate verification link. Keep marksheets, IDs and roll numbers private.</div>':'';
  const sub=s.kind==='education'?'College or school':s.kind==='certificates'?'Issued by':'Subtitle or organisation';
  const link=s.kind==='certificates'?'Certificate verification URL':s.kind==='projects'?'Source link':'Link';
  return back(s.title,()=>go(tab,section))+head(it.title?'Edit item':'New item',s.title)+caution+
   card('',field(it,'title','Title',120)+field(it,'sub',sub,180)+field(it,'period','Date or period',60)+field(it,'description','Description or outcome',2400,'',true)+field(it,'tags','Tags',240,'Separate tags with commas.')+(s.kind==='activity'?field(it,'counts','Contributions per week',440,'Enter up to 52 numbers, separated by commas.'):''))+
   card('Links',field(it,'url',link,500,'Use https:// or a plain email.')+field(it,'caption','Link text',50)+field(it,'demo','Demo or second link',500)+field(it,'demoText','Second link text',50))+
   card('Image & icon',pictureBox(it,'cover','Cover image')+field(it,'alt','Image description',140)+choice(it,'icon','Icon',iconList,'auto')+field(it,'symbol','Custom icon text',5))+
   '<div class="minihead">Extra details'+btn('Add field',()=>{modify(()=>it.extra.push({label:'',value:''}));focusNew('newField')},'','plus',it.extra.length>=15)+'</div>'+
   it.extra.map((f,i)=>'<div '+(i===it.extra.length-1?'id="newField"':'')+'>'+card('',field(f,'label','Label',45)+field(f,'value','Value',300)+order(it.extra,i,'field'))+'</div>').join('')+
   more('Visibility',visible(it))+card('Item order',order(s.entries,entry,'item',n=>go(tab,section,n),()=>go(tab,section)))+
   btn('Done editing item',()=>go(tab,section),'wide primary');
 }


 function designUI(){
  const d=state.design;
  const title={home:'Home',cv:'View résumé',pdf:'PDF download',back:'Back to top',close:'Close',print:'Print hint',link:'Default link',demo:'Live demo',all:'All tags',week:'Weekly activity',menu:'Menu',contactTitle:'Contact title',mode:'Theme switch'};
  return head('Design','Style the page. Open Preview to check your changes.')+
   card('Colour & type',choice(d,'theme','Accent',{orange:'Orange',blue:'Blue',green:'Green',purple:'Purple',pink:'Pink'},'orange')+
    '<label class="field">Custom accent<input type="color" value="'+E(d.accent||'#ff5219')+'"'+input(d,'accent')+'><small>Custom colour overrides the preset.</small></label>'+
    btn('Use preset colour',()=>modify(()=>d.accent=''),'wide')+toggle(d,'dark','Start in dark mode')+toggle(d,'allowTheme','Let visitors switch themes',true)+
    choice(d,'face','Heading type',{sans:'Modern sans',serif:'Serif',mono:'Monospace'},'sans')+choice(d,'size','Name size',{normal:'Medium',small:'Small',large:'Large'},'normal'))+
   card('Layout',choice(d,'align','Photo or artwork position',{right:'Right / below',left:'Left / above'},'right')+choice(d,'density','Spacing',{regular:'Regular',compact:'Compact'},'regular')+choice(d,'shape','Button corners',{round:'Pill',soft:'Soft',square:'Square'},'round')+
    Object.entries({nav:'Top navigation',logo:'Logo',dot:'Accent dots',sectionIcon:'Section icons',showGrid:'Background dots',footerOn:'Footer',contactBar:'Repeat profile links at the bottom'}).map(([k,l])=>toggle(d,k,l,true)).join(''))+
   more('Buttons & labels',field(d,'tabTitle','Browser tab title')+Object.entries(labelDefaults).map(([k,v])=>field(d.labels,k,title[k],60,'',false,v)).join(''))+help();
 }
 function draftPDF(){
  // Work entirely on this device, using the same current state as the publisher.
  const p=checkState(state);
  if(!p.prefs.showPDF)return;
  const file=makePDF(p);
  if(!file){message('Use View résumé and Print for scripts that require browser fonts.');return}
  const url=URL.createObjectURL(new Blob([file],{type:'application/pdf'}));
  const a=document.createElement('a');a.download=pdfName(p);a.href=url;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
 function resumeUI(){
  const p=state.profile;
  return head('Résumé','Your résumé uses your profile and sections. Adjust the copy here for applications.')+
  card('Download options',toggle(p,'showCV','View résumé button',true)+toggle(p,'showPDF','Downloadable PDF',true) +
   '<p class="hint" id="pdfStatus" role="status"></p>'+
   '<div id="pdfDraft" hidden>'+btn('Download draft PDF',draftPDF,'wide','save')+'</div>')+
  card('Résumé introduction',field(p,'cvTitle','Résumé headline',120,'Leave blank to use your profile headline.')+toggle(p,'resumeBio','Include a summary',true)+field(p,'cvBio','Summary',1500,'Leave blank to use your profile bio.',true))+
  card('Leave out of résumé',hint('Checked sections stay on your website but are left out of the résumé and PDF.')+state.sections.map(s=>toggle(s,'omitFromCV',s.title||'Untitled section')).join(''))+
  btn('Preview résumé',()=>showPreview(true),'wide','paper',!p.showCV&&!p.showPDF);
 }
 function help(){
  return '<div class="help">'+hint('Anyone can open this editor. Your draft stays in this browser. Only a GitHub account with write access can publish.')+
  '<div class="row pad">'+btn('How to publish',guide,'','save')+btn('Reset draft',reset,'danger')+'</div></div>';
 }
 function reset(){
  confirmAction('Reset draft?','Your unpublished changes on this device will be discarded. No GitHub files will change.',async()=>{
   clearTimeout(timer);generation++;snapshot=[];dirty=false;restore=null;state=structuredClone(initial);$('#resumeDraft').hidden=true;
   if(db)try{await store('delete')}catch{message('Could not clear saved draft.')}
   $('#undo').disabled=true;status('Published version');go('Profile');
  });
 }
 function draw(){
  actions={};inputs={};fieldId=0;actionId=0;lastEdit='';
  const screens={Profile:profileUI,Sections:sectionsUI,Design:designUI,'Résumé':resumeUI};
  const items={Profile:'person',Sections:'layers',Design:'edit','Résumé':'paper',Preview:'eye'};
  const active=document.body.classList.contains('showPreview')?'Preview':tab;
  nav.innerHTML=Object.entries(items).map(([name,sym])=>'<button '+(name===active?'aria-current="page"':'')+(name==='Preview'?' class="previewOnly"':'')+act(()=>name==='Preview'?showPreview(false):go(name))+'>'+icon(sym,21)+E(name)+'</button>').join('');
  form.innerHTML=screens[tab]();
 }
 function fit(){
  const stage=$('#stage');
  if(!stage.clientWidth)return;
  const width=previewPhone?stage.clientWidth:Math.max(1160,stage.clientWidth);
  const scale=stage.clientWidth/width;
  frame.style.width=width+'px';frame.style.height=Math.ceil(stage.clientHeight/scale)+'px';
  frame.style.transform='scale('+scale+')';
 }
 function resize(narrow){
  previewPhone=narrow;$('#stage').classList.toggle('phone',narrow);
  $('#narrow').classList.toggle('active',narrow);$('#wide').classList.toggle('active',!narrow);fit();
 }
 let reviewingCV=false;
 function review(force=false){
  try{
   const showPage=force||!phone.matches||document.body.classList.contains('showPreview');
   const report=$('#pdfStatus'),draft=$('#pdfDraft');
   if(draft){draft.hidden=true;report.textContent=''}
   const p=checkState(state);message();
   if(!showPage&&!report)return;
   const pdf=p.prefs.showPDF?makePDF(p):'';
   if(report&&p.prefs.showPDF){
    const count=pdf&&Number(pdf.match(/\/Type \/Pages \/Count (\d+)/)?.[1]);
    report.textContent=!pdf?'For Hindi or other unsupported characters, use View résumé and Print to PDF.':
     count===1?'1 page · A4. Your PDF fits on one page.':
     count+' pages · A4. Shorten the summary or leave out optional items below to fit one page.';
    draft.hidden=!pdf;
   }
   if(!showPage)return;
   let html=publicHTML(p,pdf);
   if(reviewingCV&&html.includes('id="resume"')){
    html=html.replace('</style>','@media screen{.site>header,.site>main,.site>footer,.resumeBar{display:none!important}#resume{display:block!important;background:white}} </style>');
   }
   frame.srcdoc=html;fit();
  }catch(e){message(e.message+' Fix this before saving.');}
 }
 function showPreview(cv){
  reviewingCV=!!cv;
  if(phone.matches){document.body.classList.add('showPreview');draw();window.scrollTo(0,0)}
  else if(cv){$('#closePreview').style.display='inline-flex';$('#closePreview').textContent='Website'}
  review(true);
 }
 $('#closePreview').onclick=()=>{reviewingCV=false;$('#closePreview').style.display='';$('#closePreview').textContent='Edit';document.body.classList.remove('showPreview');draw();review()};
 $('#narrow').onclick=()=>resize(true);$('#wide').onclick=()=>resize(false);
 if('ResizeObserver' in window)new ResizeObserver(fit).observe($('#stage'));
 window.addEventListener('resize',fit);
 phone.addEventListener('change',()=>{document.body.classList.remove('showPreview');reviewingCV=false;resize(phone.matches);draw();review()});
 document.addEventListener('click',ev=>{
  const el=ev.target.closest('[data-act]');
  if(!el||awaiting)return;
  try{actions[el.dataset.act]?.()}catch(e){warn(e)}
 });
 async function convert(file){
  ensure(['image/jpeg','image/png','image/webp'].includes(file.type),'Choose a JPG, PNG or WebP image.');
  ensure(file.size<14*1024*1024,'Choose a photo smaller than 14 MB.');
  const image=new Image(),url=URL.createObjectURL(file);
  try{
   image.src=url;await image.decode();
   ensure(image.naturalWidth*image.naturalHeight<=36000000,'Use a smaller photo, under 36 megapixels.');
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   for(const width of [1280,960,720]){
    const ratio=Math.min(1,width/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const jpeg=canvas.toDataURL('image/jpeg',.83);
    if(jpeg.length<1250000&&jpeg.startsWith('data:image/jpeg;base64,/9j/'))return jpeg;
   }
   throw Error('Choose a smaller photo.');
  }finally{URL.revokeObjectURL(url)}
 }
 form.addEventListener('input',ev=>{
  const el=ev.target,cfg=inputs[el.dataset.field];if(!cfg||cfg.kind==='image')return;
  const {o,k,kind}=cfg;
  remember(String(el.dataset.field));
  o[k]=kind==='check'?el.checked:el.value;
  if(o===state.design&&k==='theme'){o.accent='';form.querySelector('[type=color]').value=({orange:'#ff5219',blue:'#2d65fc',green:'#009873',purple:'#9952ea',pink:'#e63076'})[o.theme]}
  change();
 });
 form.addEventListener('change',async ev=>{
  const el=ev.target,cfg=inputs[el.dataset.field];if(!cfg)return;
  if(cfg.kind==='choice'&&cfg.k==='kind')draw();
  if(cfg.kind!=='image'||!el.files?.[0]||awaiting)return;
  const {o,k}=cfg;
  clearTimeout(renderJob);
  try{
   awaiting=true;$('#save').disabled=true;status('Preparing image…');
   const data=await convert(el.files[0]);
   const key='photo_'+Date.now()+'_'+Math.random().toString(36).slice(2,7);
   modify(()=>{state.images[key]=data;o[k]=key;if(k==='photo')o.art='auto'});
   message();
  }catch(e){el.value='';warn(e);status('Choose another photo')}
  finally{awaiting=false;$('#save').disabled=false;}
 });
 $('#undo').onclick=()=>{
  if(!snapshot.length||awaiting)return;
  state=snapshot.pop();if(!state.sections[section]){section=-1;entry=-1}else if(!state.sections[section].entries[entry])entry=-1;
  draw();change();
 };
 function guide(){
  modalShow('Publish from your phone','<p>Make all your edits together. Use <strong>Preview</strong> to check the result.</p><p>Tap <strong>Save update</strong>, then download the single file. GitHub par <strong>Choose your files</strong> se wahi file chuno, phir <strong>Commit changes</strong> karo.</p><p>Keep the filename exactly <b>portfolio-profile.json</b>. Agar phone ne (1) joda hai, toh upload se pehle naam theek karo.</p><p>Wait for <b>Publish portfolio</b> to finish, then refresh this page. Your public website and résumé update together.</p><div class="callout">Use this editor for all changes after your first upload. The older sections and design files become backups. Hidden data in the repository stays public.</div>');
 }
 function anchor(url,text,cls=''){
  return '<a class="wide '+cls+'" href="'+E(url)+'" target="_blank" rel="noopener noreferrer">'+E(text)+'</a>';
 }
 $('#save').onclick=async()=>{
  if(awaiting)return;
  try{
   checkState(state);cleanImages();const json=pack(state);
   const checked=unpack(JSON.parse(json));checkState(checked);message();
   clearTimeout(timer);await persist();
   modalShow('Save update','<p>Ek file mein saare edits aur nayi photos hain. Abhi website par kuch nahi badla hai.</p>'+
   '<div class="callout"><b>portfolio-profile.json</b><br>'+Math.ceil(new Blob([json]).size/1024)+' KB · For a public repository<br>Private marksheets, identity documents aur passwords ismein mat rakho.</div>'+
   '<button class="primary wide" id="download">1. Download update</button>'+
   '<div id="publishStep" hidden><p>Phone mein filename <b>portfolio-profile.json</b> hi hona chahiye. Agar naam mein (1) ho toh use hatao.</p>'+
   (repo?anchor(upload,'2. Open GitHub upload','primary'):'<p>In your portfolio repository open <b>Add file → Upload files</b>.</p>')+
   '<p><b>3.</b> Choose the downloaded file and select <b>Commit changes</b> on <b>'+E(branch)+'</b>. Only GitHub users with write access can publish.</p>'+
   (repo?anchor(base+'/actions','Check deployment'):'')+'</div>'+
   '<p>Before uploading, make sure this draft is the version you want to publish. It replaces the whole profile.</p>');
   $('#download').onclick=()=>{
    const a=document.createElement('a');const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));a.href=url;a.download='portfolio-profile.json';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    $('#publishStep').hidden=false;$('#download').textContent='Download again';$('#download').classList.remove('primary');
    $('#publishStep').scrollIntoView({block:'nearest'});
   }
  }catch(e){warn(e)}
 };
 function activate(){
  draw();resize(previewPhone);review();$('#save').disabled=false;
 }
 status('Published version',true);
 try{db=await openDb();restore=await store('get')}catch{}
 function compareDraft(data){
   return JSON.stringify(data,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 }
 if(restore?.data&&compareDraft(restore.data)===compareDraft(initial)){
   try{await store('delete')}catch{}restore=null;
 }
 if(restore?.data){
  const newer=restore.revision!==revision;
  const bar=$('#resumeDraft');
  bar.innerHTML='<span>'+(newer?'Website changed. There is an older draft on this device.':'A draft is saved on this device.')+'</span><div class="row"><button id="restore">Restore draft</button><button id="discard">Discard</button></div>';
  bar.hidden=false;
  $('#restore').onclick=()=>{
   if(!restore)return;
   const apply=()=>{remember();state=restore.data;bar.hidden=true;restore=null;change();go('Profile')};
   if(newer)confirmAction('Use older draft?','Check the latest public version before uploading this draft. Publishing it would replace newer edits.',apply);else apply();
  };
  $('#discard').onclick=reset;
 }
 activate();
 document.addEventListener('visibilitychange',()=>{if(document.hidden)persist()});
 }catch(e){
  status('Editor unavailable');message('Editor load nahi hua. Refresh karke dobara try karo. '+e.message);
  $('#form').innerHTML='<h1>Could not load portfolio</h1><p class="pad">Make sure your public GitHub repository is available. Your live page is unchanged.</p><button id="reload" class="pad">Try again</button>';
  $('#reload').onclick=()=>location.reload();
 }
}


const sourceProfile=load('profile');
const state=unpack(sourceProfile,load('sections'),load('design'));
activeImages=state.images;
let warning='';
if(state.profile.photo&&!Object.hasOwn(state.images,state.profile.photo)){
 try{
  resolvePicture(state.profile.photo);
 }catch(e){
  // Rescue a V3 setup with an invalid photo. Keep the live page and editor usable.
  if(sourceProfile.studio)throw e;
  state.profile.photo='';
  if(state.profile.art==='photo')state.profile.art='auto';
  warning='Photo load nahi hui. Photo button se gallery mein se dobara chuno.';
  console.log('Legacy photo unavailable. Choose a photo in the editor.');
 }
}
const profile=checkState(state);


const filePDF=profile.prefs.showPDF?makePDF(profile):'';
const html=publicHTML(profile,filePDF);
assert(!/<(script|iframe|embed|object|form|button)\b/i.test(html),'Unexpected interactive code in output.');
assert(!html.includes('data-act=')&&!html.includes('PRIVATE-portfolio.json'),'Unexpected editor content.');
assert(html.includes("script-src 'none'")&&html.includes("connect-src 'none'"));
if(profile.prefs.showPDF&&!filePDF){
 console.log('This résumé needs browser Print / Save PDF for its character set.');
}


const dest=join(root,'portfolio-output');
if(!existsSync(dest))mkdirSync(dest);
assert(lstatSync(dest).isDirectory(),'Use a regular output directory.');
const artifacts=['index.html','studio.js','studio.css','data.json'];
for(const name of readdirSync(dest)){
 assert(['edit','index.html'].includes(name),'Unexpected public file.');
 const item=lstatSync(join(dest,name));
 assert(name==='edit'?item.isDirectory():item.isFile(),'Unsafe public path.');
}
const edit=join(dest,'edit');
if(!existsSync(edit))mkdirSync(edit);
for(const name of readdirSync(edit))assert(artifacts.includes(name)&&lstatSync(join(edit,name)).isFile(),'Unexpected editor file.');
const repo=process.env.GITHUB_REPOSITORY||'';
const sha=process.env.GITHUB_SHA||'';
const branch=process.env.GITHUB_REF_NAME||'main';
if(repo){
 assert(/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo),'Unexpected repository name.');
 assert(/^[0-9a-f]{40,64}$/.test(sha),'Missing GitHub revision.');
 assert(/^[a-zA-Z0-9_.\/-]+$/.test(branch),'Unsupported branch name.');
}
// Only normal public fields go into the editor. With hidden items the browser
// retrieves the unmodified sources from the owner's PUBLIC GitHub commit instead.
function project(obj,keys){
 const out={};
 for(const [k,child] of Object.entries(keys)){
  const v=obj?.[k];if(v==null)continue;
  if(child===true){if(typeof v==='string'||typeof v==='boolean'||typeof v==='number')out[k]=v}
  else out[k]=Array.isArray(v)?v.map(x=>project(x,child)):project(v,child);
 }
 return out;
}
const hasHidden=state.profile.links.some(x=>x.hideFromSite)||state.sections.some(s=>s.hideFromSite||s.entries.some(e=>e.hideFromSite));
const current={profile:project(state.profile,sourceKeys.profile),sections:state.sections.map(s=>project(s,sourceKeys.sections.sections)),design:project(state.design,sourceKeys.design),images:{}};
const published=new Set([profile.photo,...profile.sections.flatMap(s=>s.items.map(x=>x.cover))].filter(Boolean));
for(const [k,url] of originalPhotos)if(published.has(url))legacy[k]=url;
for(const [k,url] of Object.entries(state.images))if(published.has(url))current.images[k]=url;
const pull=hasHidden||findMedia(state).some(k=>!Object.hasOwn(current.images,k)&&!Object.hasOwn(legacy,k));
const initial={repo,branch,sha,warning,commonCSS,legacy,state:pull?null:current};
const source="'use strict';\n"+portfolioTools.toString()+"\n("+studio.toString()+")();\n";
writeFileSync(join(dest,'index.html'),html,'utf8');
writeFileSync(join(edit,'index.html'),editorHTML,'utf8');
const faceCSS=commonCSS.split('\n').filter(line=>line.startsWith('@font-face')).join('\n');
writeFileSync(join(edit,'studio.css'),faceCSS+'\n'+editorStyles,'utf8');
writeFileSync(join(edit,'studio.js'),source,'utf8');
writeFileSync(join(edit,'data.json'),JSON.stringify(initial),'utf8');
console.log('Portfolio and editor ready. Open the website followed by /edit/ after deployment.');

