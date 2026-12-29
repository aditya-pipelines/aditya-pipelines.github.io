// Portfolio v3. Only GitHub Actions runs this file. No dependencies or network requests.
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
 const raw=read('portfolio-'+kind+'.json',2*limit);
 const data=JSON.parse(raw);
 assert(data&&typeof data==='object'&&!Array.isArray(data),'Expected a JSON object in '+kind);
 return data;
}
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
let imageBytes=0;
function picture(raw){
 const path=text(raw,500,'Image');
 if(!path)return '';
 const clean=path.replace(/^\/+/,'');
 assert(clean.startsWith('portfolio-images/')&&!/[\\?#\x00-\x1f]/.test(clean),'Choose a file in portfolio-images.');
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
// Generate a small, selectable-text PDF from the visible résumé. No attachments or scripts.
// Other scripts and character sets use the browser's own Print to PDF for font shaping.
function makePDF(publicProfile){
 const p=cvData(publicProfile);
 const pages=[''];let y=785,unsupported=false;
 function write(op){pages[pages.length-1]+=op+'\n'}
 function space(n){if(y-n<44){pages.push('');y=785}}
 function line(raw,fs=10.7,bold=0,tone='0.13',pad=0,keep=0){
  if(!raw)return;
  const text=String(raw).replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–—−]/g,'-').replace(/[•]/g,'·').replace(/…/g,'...').replace(/\u00a0/g,' ').replace(/\t/g,' ');
  if(/[^\n\r\x20-\x7e\xa0-\xff]/.test(text)){unsupported=true;return}
  const widths=fontWidths[bold],width=c=>(widths[c.charCodeAt(0)-32]||1000)*fs/1000;
  const height=Math.round(fs*1.42);
  space(height+pad+keep);y-=pad;
  for(const paragraph of text.split(/\r?\n/)){
   let cur='',used=0;
   const flush=()=>{
    if(!cur)return;space(height);
    const hex=Array.from(cur.trimEnd(),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
    write('BT /F'+bold+' '+fs+' Tf '+tone+' g 50 '+y+' Td <'+hex+'> Tj ET');
    y-=height;cur='';used=0;
   };
   for(const word of paragraph.trim().split(/\s+/)){
    let len=0;for(const c of word)len+=width(c);
    if(used+len+width(' ')>492)flush();
    if(cur){cur+=' ';used+=width(' ')}
    for(const c of word){const n=width(c);if(used+n>492)flush();cur+=c;used+=n}
   }
   flush();
  }
 }
 line(p.name,25,1,'0.06');line([p.role,p.label].filter(Boolean).join('  |  '),12,1,'0.2');
 p.links.forEach(l=>line([l.title,l.url].filter(Boolean).join('  -  '),10,0,'0.24'));
 line(p.bio,11,0,'0.16',9);
 for(const s of p.sections){
  space(78);y-=10;write('0.74 G 0.65 w 50 '+y+' m 545 '+y+' l S');y-=21;
  line(s.title,13.6,1,'0.06',0,32);
  line(s.summary,10.5,0,'0.22',0,24);
  s.items.forEach(i=>{
   const brief=!i.date&&!i.sub&&!i.text&&!i.url&&!i.demo&&!i.tags&&!i.extra.length&&!i.counts;
   line([i.title,i.date].filter(Boolean).join('  |  '),11,brief?0:1,'0.10',brief?0:5,brief?0:17);
   line(i.sub,10.6,0,'0.22');line(i.text);
   i.extra.forEach(f=>line(f.label+': '+f.value));
   if(i.counts)line(p.prefs.week+': '+i.counts);
   line(i.tags,10,0,'0.25');line(i.url,10,0,'0.22');line(i.demo,10,0,'0.22');
  });
 }
 if(unsupported)return '';
 const objs=['','<< /Type /Catalog /Pages 2 0 R >>','',...['Helvetica','Helvetica-Bold'].map(f=>'<< /Type /Font /Subtype /Type1 /BaseFont /'+f+' /Encoding /WinAnsiEncoding >>')];
 const kids=[];
 for(const commands of pages){
  const id=objs.length;kids.push(id+' 0 R');
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F0 3 0 R /F1 4 0 R >> >> /Contents '+(id+1)+' 0 R >>');
  objs.push('<< /Length '+commands.length+' >>\nstream\n'+commands+'endstream');
 }
 objs[2]='<< /Type /Pages /Count '+pages.length+' /Kids ['+kids.join(' ')+'] >>';
 let out='%PDF-1.4\n',xref='xref\n0 '+objs.length+'\n0000000000 65535 f \n';
 for(let i=1;i<objs.length;i++){
  xref+=String(out.length).padStart(10,'0')+' 00000 n \n';
  out+=i+' 0 obj\n'+objs[i]+'\nendobj\n';
 }
 return out+xref+'trailer\n<< /Size '+objs.length+' /Root 1 0 R >>\nstartxref\n'+out.length+'\n%%EOF\n';
}
function pdfButton(p){
 if(!p.prefs.showPDF)return '';
 const content=makePDF(p);if(!content)return '';
 return '<a class="btn pdf" download="'+E((p.name.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')||'Portfolio')+'-Resume.pdf')+'" href="data:application/pdf;base64,'+btoa(content)+'">'+icon('save')+E(p.prefs.pdf)+'</a>';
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
function resume(data){
 const p=cvData(data),l=p.prefs;
 return `<aside id="resume" aria-label="${E(l.cv)}"><div class="paper"><div class="resumeBar">
 <a class="btn" href="#home">${icon('x')}${E(l.close)}</a>
 ${'<span>'+E(l.print)+'</span>'}
 </div><div class="cv"><h1>${E(p.name)}</h1><div>${E([p.role,p.label].filter(Boolean).join(' · '))}</div>
 <div class="links">${p.links.map(l=>link(l.url,l.url)).join('')}</div>
 <p>${E(p.bio)}</p>
 ${p.sections.map(s=>`<section><h2>${E(s.title)}</h2>${s.summary?'<p>'+E(s.summary)+'</p>':''}${s.items.map((i,k)=>entry(i,s,k,true,l)).join('')}</section>`).join('')}
 </div></div></aside>`;
}
function render(p){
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
 const downloadLink=pdfButton(p);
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
 ${cvEnabled?resume(p):''}</div>`;
}

function publicHTML(profile){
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
${render(p)}
</body></html>`;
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
 assert.equal(cvData(p).sections[0].items.length,1);
 assert(makePDF(p).startsWith('%PDF-'));
 assert.equal(makePDF({...p,name:'हिन्दी'}),'');
 assert.equal(safeLink('javascript:void(0)'),'');
 assert.throws(()=>normalize({...example,files:[]},seed,{}));
 assert.throws(()=>normalize({...example,art:'photo',photo:'../anything'},seed,{}));
 assert.throws(()=>normalize(example,seed,{accent:'broken'}));
 console.log('Portfolio self-checks passed.');
}
testBuild();
const profile=normalize(load('profile'),load('sections'),load('design'));
const html=publicHTML(profile);
assert(!/<(script|iframe|embed|object|form|button)\b/i.test(html),'Unexpected interactive code in output.');
assert(!html.includes('data-act=')&&!html.includes('PRIVATE-portfolio.json'),'Unexpected editor content.');
assert(html.includes("script-src 'none'")&&html.includes("connect-src 'none'"));
if(profile.prefs.showPDF&&!makePDF(profile)){
 console.log('This résumé needs browser Print / Save PDF for its character set.');
}
const dest=join(root,'portfolio-output');
if(!existsSync(dest))mkdirSync(dest);
assert(lstatSync(dest).isDirectory(),'Use a regular output directory.');
assert(readdirSync(dest).every(n=>n==='index.html'&&lstatSync(join(dest,n)).isFile()),'The output folder must contain only index.html.');
writeFileSync(join(dest,'index.html'),html,'utf8');
console.log('Ready: portfolio-output/index.html. Public sections: '+profile.sections.length);
