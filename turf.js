/* Turven (ALTSTADT bar, december 2026): snel aanslaan wat er verkocht wordt, bijvoorbeeld bij een event.
   turf/?p=<plek>  (data-module="turf")
   - Turven: grote tegels per product. Eén tik = één stuk; kies eerst een aantal (2, 3, …) voor meer tegelijk.
     De laatste aanslagen van dit apparaat staan eronder en kunnen ongedaan worden gemaakt.
   - Overzicht: per dag hoeveel er van elk product is aangeslagen (alle apparaten samen), met bedrag als er een prijs is,
     per barmedewerker en per uur.
   - Producten: management zet de producten klaar (naam, pictogram, kleur, prijs), verbergt of verwijdert ze.
   Gegevens (zie backend.js en supabase/turf.sql):
     turf/<plek>_kaart                 {page, p:{<id>:{naam,prijs,ic,kl,volg,uit,gone}}}
     turf/<plek>_<JJJJ-MM-DD>_<apparaat>  {page, dag, dev, t:{<id>:{p,n,t,by,gone}}}
   Elk apparaat schrijft alleen zijn eigen document. Zo kunnen meer barmedewerkers tegelijk turven zonder elkaar te
   overschrijven. Het apparaat bewaart zijn aanslagen ook zelf (localStorage) en stuurt steeds het hele document,
   zodat een aanslag zonder internet niet verloren gaat: hij gaat mee zodra er weer verbinding is.
   De turfdag loopt tot 06:00 's ochtends, net als de kassadag. */
(function(){
'use strict';
var PLEKKEN=window.DV_PLEKKEN||[],SES=window.DV_SESSION||null;
var view=document.getElementById('view'),where=document.getElementById('where');
if(!SES){view.innerHTML='';return}
var met=PLEKKEN.filter(function(p){return p.turf});
var pageKey=(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||'';
var KEY=SES.mgmt?(pageKey||(met.length===1?met[0].key:'')):SES.plek;
var P=met.filter(function(p){return p.key===KEY})[0];
if(where)where.textContent=P?P.loc+' · '+P.area:SES.label;
if(!P){view.innerHTML='<div class="empty"><h3>Niet beschikbaar</h3><p>Deze afdeling turft hier niet.</p></div>';return}
document.body.setAttribute('data-loc',P.loc.toLowerCase());
var MGMT=!!SES.mgmt;

var ICONEN=['🍺','🍻','🍷','🥂','🍾','🍸','🍹','🥃','🍶','🧉','🥤','🧃','💧','☕','🍵','🥛','🍋','🍊','🥨','🍟','🌭','🍕','🥪','🧀','🍿','🍫','🍦','🎟️','⭐','🎁'];
var KLEUR={geel:'#F6E7B0',oranje:'#F8D2B4',rood:'#F2C4C4',paars:'#DCCFEA',blauw:'#C8DCEF',groen:'#CFE5CF',grijs:'#E3DFDA'};
var AANTAL=[1,2,3,4,5,6,10];
var DAGEN=['zo','ma','di','wo','do','vr','za'],MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
var S={db:null,docs:{},ready:false,tab:'turf',mult:1,dag:null,edit:null,sure:null,flash:null,err:false,busy:false,dirty:false,pend:false};
var toastT,flashT;

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function $(s,r){return (r||document).querySelector(s)}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);if(v===null)localStorage.removeItem('dv.'+k);else localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function turfdag(){var d=new Date();if(d.getHours()<6)d.setDate(d.getDate()-1);return ymd(d)}
function toDate(s){var a=String(s).split('-');return new Date(+a[0],+a[1]-1,+a[2]||1,12)}
function dayLabel(s){var d=toDate(s);return DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function hm(iso){var d=new Date(iso);return isNaN(d)?'':p2(d.getHours())+':'+p2(d.getMinutes())}
function eur(x){return '€ '+(Math.round(x*100)/100).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'.')}
function nm(s){return '<span translate="no">'+esc(s)+'</span>'}
function naam(){return (SES.naam||ls('naam')||'').trim()}
function newId(c){return c+Date.now().toString(36)+Math.random().toString(36).slice(2,5)}
function toast(msg){var t=$('#toast');if(!t)return;t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},3000)}
var FOUT='Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.';

/* ---------- dit apparaat ---------- */
var DEV=ls('turfdev');
if(!/^[a-z0-9]{6,12}$/.test(DEV||'')){DEV=Math.random().toString(36).slice(2,10).replace(/[^a-z0-9]/g,'')||('d'+Date.now().toString(36));ls('turfdev',DEV)}
var mine={dag:null,t:{}};
function lsKey(dag){return 'turf.'+KEY+'.'+dag+'.'+DEV}
function loadMine(){
  var dag=turfdag();if(mine.dag===dag)return;
  var t={};try{t=JSON.parse(ls(lsKey(dag))||'{}')||{}}catch(e){t={}}
  mine={dag:dag,t:t};
  /* oude dagen van dit apparaat opruimen (de server heeft ze) */
  try{Object.keys(localStorage).forEach(function(k){var m=/^dv\.turf\.([a-z0-9-]+)\.(\d{4}-\d{2}-\d{2})(\.[a-z0-9]+)?$/.exec(k);if(m&&m[2]<ymd(new Date(Date.now()-3*864e5)))localStorage.removeItem(k)})}catch(e){}
}
function keepMine(){ls(lsKey(mine.dag),JSON.stringify(mine.t))}
function myPath(){return 'turf/'+KEY+'_'+mine.dag+'_'+DEV}
/* wat de server van dit apparaat heeft maar het apparaat zelf niet (bijvoorbeeld na het wissen van de browser) */
function adopt(){
  var d=S.docs[KEY+'_'+mine.dag+'_'+DEV],t=(d&&d.t)||{},add=false;
  Object.keys(t).forEach(function(id){
    var x=t[id];if(!x||typeof x!=='object')return;
    if(!mine.t[id]){mine.t[id]=x;add=true}
    else if(x.gone&&!mine.t[id].gone){mine.t[id].gone=x.gone;add=true}
  });
  if(add)keepMine();
}
function flush(){
  if(!S.db)return;
  if(S.busy){S.dirty=true;return}
  S.busy=true;S.dirty=false;
  S.db.doc(myPath()).set({page:'turf',dag:mine.dag,dev:DEV,t:mine.t}).then(function(){
    S.busy=false;if(S.err){S.err=false;status()}
    if(S.dirty)flush();
  },function(){
    S.busy=false;S.dirty=true;if(!S.err){S.err=true;status()}
    setTimeout(flush,5000);
  });
}
var flushT;
function later(){clearTimeout(flushT);flushT=setTimeout(flush,250)}

/* ---------- gegevens ---------- */
function kaart(){return ((S.docs[KEY+'_kaart']||{}).p)||{}}
function prods(all){
  var p=kaart();
  return Object.keys(p).filter(function(id){var x=p[id];return x&&typeof x==='object'&&x.naam&&!x.gone&&(all||!x.uit)})
    .map(function(id){var x=p[id];return {id:id,naam:x.naam,prijs:+x.prijs>0?+x.prijs:0,ic:x.ic||'',kl:KLEUR[x.kl]?x.kl:'grijs',volg:+x.volg||0,uit:!!x.uit}})
    .sort(function(a,b){return a.volg-b.volg||(a.naam<b.naam?-1:1)});
}
/* alle aanslagen van een dag, alle apparaten samen (dit apparaat uit het eigen geheugen, dat is het nieuwst) */
function taps(dag){
  var out=[];
  function add(t,dev){Object.keys(t||{}).forEach(function(id){var x=t[id];if(x&&typeof x==='object'&&!x.gone&&x.p&&+x.n>0)out.push({id:id,dev:dev,p:x.p,n:+x.n,t:x.t||'',by:x.by||''})})}
  Object.keys(S.docs).forEach(function(id){
    var m=/^(\d{4}-\d{2}-\d{2})_([a-z0-9]+)$/.exec(id.slice(KEY.length+1));
    if(id.indexOf(KEY+'_')!==0||!m||m[1]!==dag)return;
    if(m[2]===DEV&&mine.dag===dag)return;
    add(S.docs[id].t,m[2]);
  });
  if(mine.dag===dag)add(mine.t,DEV);
  return out.sort(function(a,b){return a.t<b.t?1:-1});
}
function dagen(){
  var o={};o[turfdag()]=1;
  Object.keys(S.docs).forEach(function(id){var m=/^(\d{4}-\d{2}-\d{2})_[a-z0-9]+$/.exec(id.slice(KEY.length+1));if(id.indexOf(KEY+'_')===0&&m)o[m[1]]=1});
  return Object.keys(o).sort().reverse();
}
function counts(list){var c={};list.forEach(function(x){c[x.p]=(c[x.p]||0)+x.n});return c}

/* ---------- turven ---------- */
function tabsHtml(){
  var t=[['turf','Turven'],['tot','Overzicht']];if(MGMT)t.push(['kaart','Producten']);
  return '<div class="seg soft tu-tabs" role="group">'+t.map(function(x){return '<button type="button" data-tab="'+x[0]+'" aria-pressed="'+(S.tab===x[0])+'">'+x[1]+'</button>'}).join('')+'</div>';
}
function turfHtml(){
  var ps=prods(false);
  if(!ps.length)return '<div class="card empty"><h3>Er staan nog geen producten klaar</h3><p>'+(MGMT?'Zet eerst de producten klaar die je gaat verkopen.':'De manager zet de producten klaar.')+'</p>'+
    (MGMT?'<button type="button" class="btn primary" data-tab="kaart">Producten toevoegen</button>':'')+'</div>';
  var c=counts(taps(mine.dag));
  var h='<div class="tu-mult" role="group" aria-label="Aantal"><span class="tu-mlabel">Aantal</span>'+AANTAL.map(function(n){return '<button type="button" data-mult="'+n+'" aria-pressed="'+(S.mult===n)+'">'+n+'</button>'}).join('')+'</div>';
  h+='<div class="tu-grid">'+ps.map(function(p){
    return '<button type="button" class="tu-tile'+(S.flash===p.id?' flash':'')+'" data-p="'+esc(p.id)+'" style="--kl:'+KLEUR[p.kl]+'">'+
      (c[p.id]?'<span class="tu-badge">'+c[p.id]+'</span>':'')+
      '<span class="tu-ic" aria-hidden="true">'+esc(p.ic||p.naam.charAt(0))+'</span><span class="tu-naam" translate="no">'+esc(p.naam)+'</span>'+
      (p.prijs?'<span class="tu-prijs">'+eur(p.prijs)+'</span>':'')+'</button>';
  }).join('')+'</div>';
  var all=prods(true),byId={};all.forEach(function(p){byId[p.id]=p});
  var last=taps(mine.dag).filter(function(x){return x.dev===DEV}).slice(0,5);
  h+='<div class="card tu-last"><div class="tu-lhd"><h3>Laatst aangeslagen op dit apparaat</h3><span id="tu-status" class="pill'+(S.err?' warn':'')+'">'+(S.err?'Nog niet opgeslagen, probeert opnieuw':'Opgeslagen')+'</span></div>'+
    (last.length?'<ul class="tu-ll">'+last.map(function(x){var p=byId[x.p];return '<li><span><b>'+x.n+'×</b> '+(p?esc(p.ic)+' '+nm(p.naam):'Onbekend product')+' <span class="muted">'+hm(x.t)+'</span></span><button type="button" class="btn small ghost" data-undo="'+esc(x.id)+'">Ongedaan maken</button></li>'}).join('')+'</ul>'
      :'<p class="muted tu-none">Nog niets aangeslagen vandaag.</p>')+'</div>';
  return h;
}
function status(){var s=$('#tu-status');if(!s)return;s.className='pill'+(S.err?' warn':'');s.textContent=S.err?'Nog niet opgeslagen, probeert opnieuw':'Opgeslagen'}
function tap(pid,el){
  loadMine();
  var p=prods(false).filter(function(x){return x.id===pid})[0];if(!p)return;
  var n=S.mult;mine.t[newId('a')]={p:pid,n:n,t:new Date().toISOString(),by:naam()};
  keepMine();S.mult=1;S.flash=pid;later();
  if(navigator.vibrate)try{navigator.vibrate(15)}catch(e){}
  toast('+'+n+' '+p.naam);
  renderAll(true);
  clearTimeout(flashT);flashT=setTimeout(function(){S.flash=null;var t=$('.tu-tile.flash');if(t)t.classList.remove('flash')},450);
}

/* ---------- overzicht ---------- */
function totHtml(){
  var ds=dagen();if(ds.indexOf(S.dag)<0)S.dag=ds[0];
  var list=taps(S.dag),c=counts(list),all=prods(true),byId={},kaartAll=kaart();
  all.forEach(function(p){byId[p.id]=p});
  var h='<div class="tu-days">'+ds.slice(0,14).map(function(d){return '<button type="button" class="btn small'+(d===S.dag?' primary':'')+'" data-dag="'+d+'">'+(d===turfdag()?'Vandaag':dayLabel(d))+'</button>'}).join('')+'</div>';
  if(!list.length)return h+'<div class="card empty"><h3>Nog niets aangeslagen</h3><p>Op '+dayLabel(S.dag)+' is er nog niets geturfd.</p></div>';
  /* producten in de volgorde van de kaart, daarna wat er niet meer op staat */
  var ids=all.map(function(p){return p.id}).filter(function(id){return c[id]});
  Object.keys(c).forEach(function(id){if(ids.indexOf(id)<0)ids.push(id)});
  var tot=0,stuks=0,prijsloos=false;
  var rows=ids.map(function(id){
    var p=byId[id]||(kaartAll[id]&&kaartAll[id].naam?{naam:kaartAll[id].naam,ic:kaartAll[id].ic||'',prijs:+kaartAll[id].prijs||0}:{naam:'Onbekend product',ic:'',prijs:0});
    var b=p.prijs*c[id];tot+=b;stuks+=c[id];if(!p.prijs)prijsloos=true;
    return '<tr><td><span class="tu-tic" aria-hidden="true">'+esc(p.ic)+'</span> '+nm(p.naam)+'</td><td class="num">'+c[id]+'</td><td class="num">'+(p.prijs?eur(p.prijs):'–')+'</td><td class="num">'+(p.prijs?eur(b):'–')+'</td></tr>';
  }).join('');
  h+='<div class="tu-stats"><div class="card"><span class="muted">Aangeslagen</span><b>'+stuks+'</b></div>'+(tot?'<div class="card"><span class="muted">Bedrag</span><b>'+eur(tot)+'</b>'+(prijsloos?'<small class="muted">Producten zonder prijs tellen hier niet mee.</small>':'')+'</div>':'')+'</div>';
  h+='<div class="card"><h3>Per product</h3><div class="tu-tw"><table class="tu-t"><thead><tr><th>Product</th><th class="num">Aantal</th><th class="num">Prijs</th><th class="num">Bedrag</th></tr></thead><tbody>'+rows+
    '</tbody><tfoot><tr><td>Totaal</td><td class="num">'+stuks+'</td><td></td><td class="num">'+(tot?eur(tot):'–')+'</td></tr></tfoot></table></div></div>';
  /* per uur */
  var uur={};list.forEach(function(x){var d=new Date(x.t);if(isNaN(d))return;var k=d.getHours();uur[k]=(uur[k]||0)+x.n});
  var uk=Object.keys(uur).map(Number).sort(function(a,b){return ((a+18)%24)-((b+18)%24)}),mx=Math.max.apply(null,uk.map(function(k){return uur[k]}).concat([1]));
  h+='<div class="tu-two"><div class="card"><h3>Per uur</h3><ul class="tu-bars">'+uk.map(function(k){return '<li><span class="tu-bl">'+p2(k)+':00</span><span class="tu-bar"><i style="width:'+Math.max(4,Math.round(uur[k]/mx*100))+'%"></i></span><b>'+uur[k]+'</b></li>'}).join('')+'</ul></div>';
  var wie={};list.forEach(function(x){var k=x.by||'';wie[k]=(wie[k]||0)+x.n});
  var wk=Object.keys(wie).sort(function(a,b){return wie[b]-wie[a]});
  if(wk.length>1||wk[0])h+='<div class="card"><h3>Per barmedewerker</h3><ul class="tu-ll">'+wk.map(function(k){return '<li><span>'+(k?nm(k):'<span class="muted">Zonder naam</span>')+'</span><b>'+wie[k]+'</b></li>'}).join('')+'</ul></div>';
  return h+'</div>';
}

/* ---------- producten (management) ---------- */
function kaartHtml(){
  var ps=prods(true),e=S.edit,h='';
  if(e){
    h+='<form class="card tu-form" id="tu-form" autocomplete="off"><h3>'+(e.id?'Product aanpassen':'Nieuw product')+'</h3>'+
      '<div class="tu-frow"><div class="field"><label for="tu-naam">Naam</label><input class="input" id="tu-naam" maxlength="30" value="'+esc(e.naam||'')+'" placeholder="Bijvoorbeeld: Bier 25 cl"></div>'+
      '<div class="field tu-pf"><label for="tu-prijs">Prijs <small>(mag leeg)</small></label><input class="input" id="tu-prijs" inputmode="decimal" value="'+(e.prijs?String(e.prijs).replace('.',','):'')+'" placeholder="0,00"></div></div>'+
      '<div class="field"><label>Pictogram</label><div class="tu-icons">'+ICONEN.map(function(i){return '<button type="button" data-ic="'+i+'" aria-pressed="'+(e.ic===i)+'">'+i+'</button>'}).join('')+'</div></div>'+
      '<div class="field"><label>Kleur</label><div class="tu-kleuren">'+Object.keys(KLEUR).map(function(k){return '<button type="button" data-kl="'+k+'" aria-pressed="'+(e.kl===k)+'" style="background:'+KLEUR[k]+'" aria-label="'+k+'"></button>'}).join('')+'</div></div>'+
      '<div class="tu-fbtn"><button type="submit" class="btn primary">Opslaan</button><button type="button" class="btn ghost" data-cancel="1">Annuleren</button></div></form>';
  }else h+='<button type="button" class="btn primary tu-new" data-new="1">+ Product toevoegen</button>';
  if(!ps.length)return h+(e?'':'<div class="card empty"><h3>Nog geen producten</h3><p>Voeg de producten toe die je gaat verkopen. Ze komen als grote tegels op het turfscherm, in deze volgorde.</p></div>');
  h+='<ul class="card tu-plist">'+ps.map(function(p,i){
    return '<li class="'+(p.uit?'uit':'')+'"><span class="tu-pic" style="background:'+KLEUR[p.kl]+'" aria-hidden="true">'+esc(p.ic||p.naam.charAt(0))+'</span>'+
      '<span class="tu-pn">'+nm(p.naam)+'<small>'+(p.prijs?eur(p.prijs):'geen prijs')+(p.uit?' · verborgen':'')+'</small></span>'+
      '<span class="tu-pa"><button type="button" class="btn small" data-up="'+esc(p.id)+'"'+(i?'':' disabled')+' aria-label="Omhoog">↑</button><button type="button" class="btn small" data-down="'+esc(p.id)+'"'+(i<ps.length-1?'':' disabled')+' aria-label="Omlaag">↓</button>'+
      '<button type="button" class="btn small" data-edit="'+esc(p.id)+'">Aanpassen</button><button type="button" class="btn small" data-uit="'+esc(p.id)+'">'+(p.uit?'Tonen':'Verbergen')+'</button>'+
      '<button type="button" class="btn small danger" data-del="'+esc(p.id)+'">'+(S.sure==='del'+p.id?'Zeker? Tik nog eens':'Verwijderen')+'</button></span></li>';
  }).join('')+'</ul><p class="muted tu-hint">Verbergen haalt een product van het turfscherm; wat er al is aangeslagen blijft in het overzicht staan.</p>';
  return h;
}
function putKaart(patch){
  var path='turf/'+KEY+'_kaart';
  return S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update({p:patch}):S.db.doc(path).set({page:'turf',p:patch})});
}
function saveProd(){
  var e=S.edit,naamV=($('#tu-naam').value||'').trim(),pr=($('#tu-prijs').value||'').trim().replace(/\s|€/g,'').replace(',','.');
  if(!naamV){toast('Vul een naam in.');$('#tu-naam').focus();return}
  var prijs=pr===''?0:Math.round(parseFloat(pr)*100)/100;
  if(pr!==''&&!(prijs>=0&&prijs<10000)){toast('De prijs klopt niet.');$('#tu-prijs').focus();return}
  var id=e.id||newId('p'),ps=prods(true),old=kaart()[id]||{};
  var x={naam:naamV,prijs:prijs,ic:e.ic||'',kl:e.kl||'grijs',volg:e.id?(+old.volg||0):(ps.length?Math.max.apply(null,ps.map(function(p){return p.volg}))+1:1),uit:!!old.uit};
  var patch={};patch[id]=x;
  putKaart(patch).then(function(){S.edit=null;toast('Opgeslagen.');renderAll(true)},function(){toast(FOUT)});
}
function move(id,dir){
  var ps=prods(true),i=ps.map(function(p){return p.id}).indexOf(id),j=i+dir;if(i<0||j<0||j>=ps.length)return;
  var a=ps[i];ps[i]=ps[j];ps[j]=a;var patch={};ps.forEach(function(p,k){patch[p.id]={volg:k+1}});
  putKaart(patch).then(function(){renderAll(true)},function(){toast(FOUT)});
}

/* ---------- tekenen ---------- */
function renderAll(force){
  if(!force&&view.contains(document.activeElement)&&/INPUT|TEXTAREA/.test(document.activeElement.tagName)){S.pend=true;return}
  S.pend=false;loadMine();
  if(!S.ready){view.innerHTML='<div class="empty"><h3>Turven laden…</h3></div>';return}
  var y=window.scrollY;
  view.innerHTML='<div class="tu">'+tabsHtml()+(S.tab==='tot'?totHtml():S.tab==='kaart'&&MGMT?kaartHtml():turfHtml())+'</div>';
  if(force)window.scrollTo(0,y);
}

view.addEventListener('click',function(ev){
  var el=ev.target.closest('button');if(!el||!view.contains(el))return;var a;
  if((a=el.getAttribute('data-p'))){tap(a,el);return}
  if((a=el.getAttribute('data-mult'))){S.mult=+a;[].forEach.call(view.querySelectorAll('[data-mult]'),function(b){b.setAttribute('aria-pressed',String(b===el))});return}
  if((a=el.getAttribute('data-tab'))){S.tab=a;S.edit=null;S.sure=null;renderAll(true);window.scrollTo(0,0);return}
  if((a=el.getAttribute('data-undo'))){if(mine.t[a]){mine.t[a].gone=new Date().toISOString();keepMine();later();toast('Ongedaan gemaakt.');renderAll(true)}return}
  if((a=el.getAttribute('data-dag'))){S.dag=a;renderAll(true);return}
  if(!MGMT)return;
  if(el.hasAttribute('data-new')){S.edit={ic:'',kl:'geel'};renderAll(true);var f=$('#tu-naam');if(f)f.focus();return}
  if(el.hasAttribute('data-cancel')){S.edit=null;renderAll(true);return}
  if((a=el.getAttribute('data-ic'))){S.edit.ic=S.edit.ic===a?'':a;[].forEach.call(view.querySelectorAll('[data-ic]'),function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-ic')===S.edit.ic))});return}
  if((a=el.getAttribute('data-kl'))){S.edit.kl=a;[].forEach.call(view.querySelectorAll('[data-kl]'),function(b){b.setAttribute('aria-pressed',String(b===el))});return}
  if((a=el.getAttribute('data-edit'))){var p=prods(true).filter(function(x){return x.id===a})[0];if(p){S.edit={id:p.id,naam:p.naam,prijs:p.prijs,ic:p.ic,kl:p.kl};renderAll(true);window.scrollTo(0,0)}return}
  if((a=el.getAttribute('data-up'))){move(a,-1);return}
  if((a=el.getAttribute('data-down'))){move(a,1);return}
  if((a=el.getAttribute('data-uit'))){var q=kaart()[a],pt={};if(q){pt[a]={uit:!q.uit};putKaart(pt).then(function(){renderAll(true)},function(){toast(FOUT)})}return}
  if((a=el.getAttribute('data-del'))){
    if(S.sure!=='del'+a){S.sure='del'+a;renderAll(true);return}
    S.sure=null;var pd={};pd[a]={gone:new Date().toISOString()};putKaart(pd).then(function(){toast('Verwijderd.');renderAll(true)},function(){toast(FOUT)});
  }
});
view.addEventListener('submit',function(ev){ev.preventDefault();if(ev.target.id==='tu-form'){var e=S.edit;e.naam=$('#tu-naam').value;saveProd()}});
view.addEventListener('focusout',function(){setTimeout(function(){if(S.pend)renderAll(false)},0)});
window.addEventListener('online',function(){if(S.err||S.dirty)flush()});

loadMine();renderAll(true);
if(window.claude&&window.claude.use)window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  db.collection('turf').limit(2000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.docs=o;S.ready=true;loadMine();adopt();renderAll(false);
  });
  /* wat nog niet op de server staat (bijvoorbeeld van voor het herladen zonder internet) alsnog versturen */
  db.doc('turf/'+KEY+'_'+turfdag()+'_'+DEV).get().then(function(s){
    loadMine();adopt();var srv=(s.exists&&s.data().t)||{};
    if(Object.keys(mine.t).some(function(id){return !srv[id]||(!!mine.t[id].gone!==!!srv[id].gone)}))flush();
  });
  setInterval(function(){if(!document.hidden&&S.tab==='turf'&&mine.dag!==turfdag())renderAll(false)},60000);
});
})();
