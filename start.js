/* Startpagina = het overzicht. Een afdeling ziet haar eigen overzicht met wat er vandaag nog openstaat
   (checklijsten, parkeren, temperaturen); management ziet alle afdelingen en kan er één openen (?p=<plek>).
   Wie er is ingelogd staat in window.DV_SESSION (backend.js); de plekken komen uit plekken.js.
   De rekenregels hieronder volgen die van checklijst.js, parkeren.js en temperatuur.js: pas je daar iets aan
   aan wat "af", "te laat" of "actie nodig" is, pas het dan ook hier aan. */
(function(){
'use strict';
var SES=window.DV_SESSION||null,PLEKKEN=window.DV_PLEKKEN||[];
var view=document.getElementById('view'),where=document.getElementById('where');
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
if(!SES){view.innerHTML='';if(where)where.hidden=true;return}   /* niet ingelogd: het inlogscherm staat ervoor */
if(where)where.textContent=SES.label;
if(SES.loc)document.body.setAttribute('data-loc',SES.loc);

var DAGEN=['zo','ma','di','wo','do','vr','za'],MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
var COLS=['check','checklog','park','parklog','temp','templog','logboek','kamer'],D={},got={},ready=false;
/* management ziet ook wanneer er voor het laatst voorraad is geteld */
if(SES.mgmt)COLS.push('counts');
COLS.forEach(function(c){D[c]={}});
/* welke afdeling staat open: een afdeling altijd zichzelf, management kiest er één of ziet ze allemaal */
var VIEWKEY=SES.mgmt?((/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||''):SES.plek;
if(!PLEKKEN.some(function(p){return p.key===VIEWKEY&&SES.sees(p.key)}))VIEWKEY='';

function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function today(){return ymd(new Date())}
function toDate(s){var a=s.split('-');return new Date(+a[0],+a[1]-1,+a[2]||1,12)}
function addDays(s,n){var d=toDate(s);d.setDate(d.getDate()+n);return ymd(d)}
function wday(s){var d=toDate(s).getDay();return d===0?7:d}
function isoWeek(s){var d=toDate(s);d.setDate(d.getDate()+4-wday(s));var y=d.getFullYear(),w=Math.ceil(((d-new Date(y,0,1,12))/864e5+1)/7);return y+'-W'+p2(w)}
function dayLabel(s){var d=toDate(s);return DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function mins(t){var a=/^(\d{1,2}):(\d{2})/.exec(t||'');return a?+a[1]*60+ +a[2]:null}
function nowMin(){var d=new Date();return d.getHours()*60+d.getMinutes()}
function isDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||'')}
function ord(x){return typeof x==='number'?x:999}

/* ---------- checklijsten (zie checklijst.js) ---------- */
function cLists(K){
  var o=((D.check[K]||{}).lists)||{};
  return Object.keys(o).map(function(id){var l=o[id]||{};return {id:id,name:l.name||'Lijst',freq:/^(week|maand)$/.test(l.freq)?l.freq:'dag',start:l.start||null,end:l.end||null,ord:ord(l.ord),since:l.since||null,gone:l.gone||null,tasks:l.tasks||{}}})
    .sort(function(a,b){return a.ord-b.ord||a.name.localeCompare(b.name,'nl')});
}
function cTasks(l){
  return Object.keys(l.tasks).map(function(id){var t=l.tasks[id]||{};return {id:id,type:/^(getal|tekst|kop)$/.test(t.type)?t.type:'check',days:Array.isArray(t.days)&&t.days.length?t.days:null,req:!!t.req,since:t.since||null,gone:t.gone||null}});
}
function cEntry(K,l,key){
  var id=l.freq==='week'?K+'_'+key.slice(0,4)+'-w':l.freq==='maand'?K+'_'+key.slice(0,4)+'-m':K+'_'+key.slice(0,7);
  var grp=l.freq==='week'?'weeks':l.freq==='maand'?'months':'days',k=l.freq==='dag'?key.slice(8):key.slice(5);
  var d=D.checklog[id],g=d&&d[grp]&&d[grp][k];return (g&&g[l.id]&&g[l.id].t)||{};
}
function cFilled(t,e){if(!e)return false;if(t.type==='check')return e.v===true;if(t.type==='getal')return typeof e.v==='number';return typeof e.v==='string'&&e.v.trim()!==''}
function cProgress(K,l,key){
  var e=cEntry(K,l,key),ts=cTasks(l).filter(function(t){
    if(cFilled(t,e[t.id]))return true;
    if(l.freq!=='dag')return !t.gone;
    if(t.since&&t.since>key)return false;
    if(t.gone&&key>=t.gone)return false;
    return !t.days||t.days.indexOf(wday(key))>=0;
  }).filter(function(t){return t.type==='check'||((t.type==='getal'||t.type==='tekst')&&t.req)});
  var done=ts.filter(function(t){return cFilled(t,e[t.id])}).length;
  return {done:done,total:ts.length,complete:ts.length>0&&done===ts.length,any:Object.keys(e).length>0};
}
function overMidnight(l){var a=mins(l.start),b=mins(l.end);return l.freq==='dag'&&a!==null&&b!==null&&b<a}
/* de lijsten van nu, elk met een stand: klaar, laat, bezig, open of straks (de dienst is nog niet begonnen) */
function checkState(K){
  var td=today(),n=nowMin();
  return cLists(K).map(function(l){
    var day=overMidnight(l)&&n<mins(l.end)+120&&n<mins(l.start)?addDays(td,-1):td;
    var key=l.freq==='week'?isoWeek(day):l.freq==='maand'?day.slice(0,7):day,p=cProgress(K,l,key);
    var exp=(!l.since||l.since<=day)&&(!l.gone||day<l.gone);
    if(!exp&&!p.any)return null;
    var st='open',a=mins(l.start),b=mins(l.end);
    if(p.complete)st='klaar';
    else if(l.freq!=='dag')st=p.done?'bezig':'open';
    else if(b!==null&&(overMidnight(l)?(key<td&&n>b):n>b))st='laat';
    else if(p.done)st='bezig';
    else if(a!==null&&key===td&&n<a)st='straks';
    return {l:l,p:p,st:st,time:l.freq==='week'?'deze week':l.freq==='maand'?'deze maand':(l.start&&l.end?l.start+'–'+l.end:l.end?'vóór '+l.end:l.start?'vanaf '+l.start:'')};
  }).filter(Boolean);
}

/* ---------- doorlopende taken (zie doorlopend.js; rekenregels in plekken.js) ---------- */
function remState(K){
  var T=window.DV_DOORLOPEND,cfg=D.check[K];
  if(!T||!T.all(cfg).length)return null;
  var slot=T.slot(new Date()),r=T.record(D.checklog,K,slot),day=T.day(D.checklog,K,slot.day),done=Object.keys(day).sort(),last=done[done.length-1];
  return {slot:slot,done:!!r,n:done.length,last:last?last.slice(0,2)+':'+last.slice(2)+(day[last].by?' door '+day[last].by:''):''};
}

/* ---------- parkeren (zie parkeren.js) ---------- */
function parkState(K){
  var td=today(),cfg=D.park[K]||{},spots=cfg.spots||{},o={bad:0,act:0,out:0,mews:0,sold:0,total:0,key:null,keyMiss:null};
  var sold={};
  Object.keys(spots).forEach(function(id){if(!(spots[id]||{}).gone)o.total++});
  Object.keys(D.parklog).forEach(function(id){
    if(id.indexOf(K+'_')!==0)return;
    var bs=(D.parklog[id]||{}).b||{};
    Object.keys(bs).forEach(function(bid){
      var b=bs[bid];if(!b||b.gone||b.noshow||b.kind==='blok'||!isDate(b.from)||!isDate(b.to)||!b.spot)return;
      if(b.from<=td&&td<b.to)sold[b.spot]=1;
      if(!b.mews){if(b.from<=td)o.bad++;else o.mews++}
      var dep=(b.dep==='cash'||b.dep==='cc')&&!b.depBack;
      if(b.from<=td&&td<b.to){
        if(!b.keyOut){if(b.from===td)o.act++;else o.bad++}
        else if(!b.room||!b.plate||!b.dep)o.bad++;
      }else if(b.to<=td){
        if(!b.keyOut)o.bad++;
        else if(!b.keyBack||dep){if(b.to===td)o.out++;else o.bad++}
      }
    });
  });
  o.sold=Object.keys(sold).length;
  /* sleutelcontrole per dienst (tijdvakken in plekken.js): de laatste uitkomst, en of de controle van nu gedaan is */
  var TIJD=window.DV_SLEUTELTIJD;
  if(TIJD){
    var all=TIJD.all(D.parklog,K),keys=Object.keys(all).sort(),lastKey=keys[keys.length-1],cur=TIJD.slot(new Date());
    if(lastKey&&all[lastKey].ok===false){o.keyMiss={day:lastKey.slice(0,10),label:lastKey.slice(11)+':00',r:all[lastKey]};o.bad++}
    if(!all[cur.key]){if(cur.open)o.key='nu';else if(keys.length&&keys[0]<cur.key)o.key='gemist'}
    o.keyLabel=cur.label;
  }
  return o;
}

/* ---------- temperaturen (zie temperatuur.js) ---------- */
function tempState(K){
  var td=today(),dev=(D.temp[K]||{}).devices||null,o={set:!!dev,total:0,done:0,bad:0};
  if(!dev)return o;
  var l=D.templog[K+'_'+td.slice(0,7)],dd=l&&l.days&&l.days[td.slice(8)],m=(dd&&dd.m)||{};
  Object.keys(dev).forEach(function(id){
    var d=dev[id]||{},x=m[id],has=!!x&&typeof x.t==='number';
    if(!((!d.since||d.since<=td)&&(!d.gone||td<d.gone))&&!has)return;
    o.total++;if(has){o.done++;if(x.t>(typeof x.mx==='number'?x.mx:(typeof d.max==='number'?d.max:7)))o.bad++}
  });
  return o;
}

/* ---------- samenvatting per afdeling ---------- */
function summary(p){
  var s={p:p,open:0,bad:0,check:checkState(p.key)};
  s.check.forEach(function(c){if(c.l.freq!=='dag')return;if(c.st==='laat'){s.open++;s.bad++}else if(c.st==='bezig'||c.st==='open')s.open++});
  s.rem=remState(p.key);if(s.rem&&!s.rem.done)s.open++;
  if(p.park){
    var k=s.park=parkState(p.key);
    s.open+=k.bad+k.act+k.out+(k.key?1:0);s.bad+=k.bad+(k.key==='gemist'?1:0);
  }
  if(p.kamers&&window.DV_KAMERS){
    var r=s.kamers=window.DV_KAMERS.state(D.kamer,p.key,new Date());
    if(r.today<r.doel)s.open++;
    s.open+=r.dep+r.late;s.bad+=r.late;
  }
  if(p.temp){
    var t=s.temp=tempState(p.key);
    if(t.set&&t.done<t.total)s.open++;
    s.open+=t.bad;s.bad+=t.bad;
  }
  return s;
}
function pill(cls,txt){return '<span class="pill'+(cls?' '+cls:'')+'">'+esc(txt)+'</span>'}
function n(x,een,meer){return x+' '+(x===1?een:meer)}
var CST={klaar:['good','Klaar'],laat:['bad','Te laat'],bezig:['warn','Bezig'],open:['warn','Nog te doen'],straks:['','Begint later']};
function card(href,title,sub,cls,head,lines){
  return '<a class="ovcard'+(cls?' '+cls:'')+'" href="'+href+'"><span class="ovhead"><span><b>'+esc(title)+'</b>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</span>'+head+'<span class="menu-go" aria-hidden="true">›</span></span>'
    +(lines.length?'<span class="ovlines">'+lines.map(function(x){return '<span class="ovline"><span>'+x[0]+'</span>'+x[1]+'</span>'}).join('')+'</span>':'')+'</a>';
}
function tile(href,title,sub){return '<a class="tile" href="'+href+'"><span><b>'+esc(title)+'</b><small>'+esc(sub)+'</small></span><span class="menu-go" aria-hidden="true">›</span></a>'}

function checkCard(s){
  var p=s.p,cs=s.check,late=cs.filter(function(c){return c.st==='laat'}).length,todo=cs.filter(function(c){return c.l.freq==='dag'&&(c.st==='bezig'||c.st==='open')}).length;
  var rm=s.rem&&!s.rem.done?1:0;
  var head=!cs.length&&!s.rem?pill('','Geen lijsten'):late?pill('bad',n(late,'lijst','lijsten')+' te laat'):todo+rm?pill('warn',todo?n(todo,'lijst','lijsten')+' open':'Nu nalopen'):pill('good','Bij');
  var L=cs.map(function(c){
    var st=c.st==='straks'&&c.l.start?['','Begint om '+c.l.start]:CST[c.st];
    return [esc(c.l.name)+(c.time?' <small>'+esc(c.time)+'</small>':''),pill(st[0],st[1]+(c.st==='klaar'||c.st==='straks'?'':' · '+c.p.done+' van '+c.p.total))];
  });
  if(s.rem)L.unshift(['Doorlopende taken <small>elke 30 minuten</small>',s.rem.done?pill('good','Nagelopen om '+s.rem.slot.label):pill('warn','Blok '+s.rem.slot.label+' nu nalopen')]);
  return card('checklijst/?p='+p.key,'Checklijsten','',late?'bad':todo+rm?'warn':'',head,L);
}
function parkCard(s){
  var p=s.p,k=s.park,L=[];
  if(k.bad)L.push(['Punten die te laat zijn of niet kloppen',pill('bad',n(k.bad,'punt','punten')+' · actie nodig')]);
  if(k.keyMiss)L.push(['Sleutelcontrole van '+esc(dayLabel(k.keyMiss.day)+' '+k.keyMiss.label),pill('bad','Sleutel mist')]);
  if(k.act)L.push(['Aankomsten vandaag',pill('warn',k.act+' nog te activeren')]);
  if(k.out)L.push(['Vertrekken vandaag',pill('warn',k.out+' nog af te melden')]);
  if(k.key)L.push(['Sleutelcontrole garage <small>'+esc(k.keyLabel)+'</small>',pill(k.key==='gemist'?'bad':'warn',k.key==='gemist'?'Niet gedaan':'Nu doen')]);
  if(k.mews)L.push(['Reserveringen voor later',pill('',k.mews+' nog niet in Mews')]);
  var open=k.bad+k.act+k.out+(k.key?1:0),bad=k.bad+(k.key==='gemist'?1:0);
  if(!open)L.unshift(['Aankomsten, vertrekken, sleutels en borg',pill('good','Alles afgehandeld')]);
  return card('parkeren/?p='+p.key+(open?'#controle':''),'Parkeren',k.sold+' van '+k.total+' plekken verhuurd',bad?'bad':open?'warn':'',bad?pill('bad',n(open,'punt','punten')+' open'):open?pill('warn',n(open,'punt','punten')+' open'):pill('good','Bij'),L);
}
function tempCard(s){
  var p=s.p,t=s.temp,L=[],left=t.total-t.done;
  if(!t.set)return card(p.key+'/','Temperaturen','','',pill('','Nog niet gestart'),[]);
  if(t.bad)L.push(['Gemeten boven de norm',pill('bad',n(t.bad,'apparaat','apparaten')+' te warm')]);
  L.push(['Koelingen en vriezers vandaag',pill(left?'warn':'good',t.done+' van '+t.total+' gemeten')]);
  return card(p.key+'/','Temperaturen','',t.bad?'bad':left?'warn':'',t.bad?pill('bad','Actie nodig'):left?pill('warn',left+' nog te meten'):pill('good','Bij'),L);
}

/* logboek (zie logboek.js; rekenregels in plekken.js) */
function logCard(p){
  var g=window.DV_LOGBOEK.state(D.logboek,p.logVan||p.key,new Date()),L=[];
  if(g.urgent)L.push(['Dringend',pill('bad',g.urgent+' dringend')]);
  L.push(['Nog niet opgelost',g.open?pill('warn',g.open+' open'):pill('good','Niets open')]);
  L.push(['Genoteerd sinds gisteren 07:00',pill('',n(g.fresh,'notitie','notities'))]);
  return card('logboek/?p='+p.key,'Logboek','Opmerkingen van gasten en collega\'s',g.urgent?'bad':g.open?'warn':'',g.urgent?pill('bad',n(g.open,'punt','punten')+' open'):g.open?pill('warn',n(g.open,'punt','punten')+' open'):pill('good','Bij'),L);
}
/* kamercontrole en kamerborg (zie kamers.js; rekenregels in plekken.js) */
function kcCard(s){
  var r=s.kamers,L=[['Vandaag gecontroleerd',pill(r.today>=r.doel?'good':'warn',r.today+' van '+r.doel+' kamers')]];
  if(r.low)L.push(['Met aandachtspunten',pill('bad',n(r.low,'kamer','kamers'))]);
  return card('kamercontrole/?p='+s.p.key,'Kamercontrole','',r.today>=r.doel?'':'warn',r.today>=r.doel?pill('good','Bij'):pill('warn','Nog '+(r.doel-r.today)+' te doen'),L);
}
function kbCard(s){
  var r=s.kamers,L=[['Contante borg in de kas',pill('',n(r.borg,'borg','borgen')+' · '+eurFmt(r.sum))]];
  if(r.dep)L.push(['Vertrekt vandaag',pill('warn',r.dep+' terug te betalen')]);
  if(r.late)L.push(['Vertrokken, borg nog in de kas',pill('bad',r.late+' te laat')]);
  return card('kamerborg/?p='+s.p.key,'Kamerborg','',r.late?'bad':r.dep?'warn':'',r.late?pill('bad','Actie nodig'):r.dep?pill('warn',r.dep+' vandaag'):pill('good','Bij'),L);
}
function eurFmt(x){return '€ '+(Math.round((x||0)*100)/100).toFixed(2).replace('.',',').replace(/,00$/,'')}
function renderPlek(p){
  var s=summary(p),td=today();
  var h='<section class="stack">'+(SES.mgmt?'<a class="gate-back" href="./">‹ Alle afdelingen</a>':'')
    +'<div><h2>'+esc(p.loc+' · '+p.area)+'</h2><span class="muted">Overzicht van '+esc(dayLabel(td))+'</span></div>';
  if(!ready)h+='<div class="card"><p class="muted">Overzicht laden…</p></div>';
  else{
    h+='<div class="note ovsum '+(s.bad?'bad':s.open?'warn':'good')+'" role="status"><b>'+(s.open?n(s.open,'taak staat','taken staan')+' nog open'+(s.bad?', waarvan '+s.bad+' te laat of met actie nodig':'')+'.':'Alles is bij.')+'</b> '
      +(s.open?'Tik hieronder op een onderdeel om het af te handelen.':'Er staat op dit moment niets open.')+'</div>';
    h+='<div class="ovgrid">'+(p.park?parkCard(s):'')+(p.checks===false?'':checkCard(s))+((p.log||p.logVan)&&window.DV_LOGBOEK?logCard(p):'')+(s.kamers?kcCard(s)+kbCard(s):'')+(p.temp?tempCard(s):'')+'</div>';
  }
  h+='<div class="tiles">'+(p.stage?tile('stage/','Mijn stage','Je missies, weekcheck, quiz en voortgang'):'')+(p.haccp?tile('haccp/?p='+p.key,'HACCP','Leveringen, kerntemperaturen, terugkoelen en frituur'):'')
    +(p.derving?tile('derving/?p='+p.key,'Derving','Weggegooid, kapot, gestolen of verkeerd geboekt, per week'):'')
    +(p.voorraad&&SES.mgmt?tile('voorraad/?p='+p.key,'Voorraad tellen','Tellen, bestellen en de producten van '+p.area.toLowerCase()):'')
    +(p.voorraad&&SES.inkoop?tile('overzicht/?loc='+p.loc.toLowerCase(),'Voorraadoverzicht','In huis, ingekocht, verkocht en afwijkingen van '+p.loc)+tile('inkoop/?loc='+p.loc.toLowerCase(),'Inkoop','Facturen beoordelen en alle ingekochte producten van '+p.loc):'')+'</div></section>';
  return h;
}
/* ---------- overzicht management (Jan Willem, 9 december 2026) ----------
   Bovenaan alleen wat nu aandacht nodig heeft (te laat, dringend, actie nodig); daaronder per locatie één regel
   per afdeling met de voortgang van vandaag. Afdelingen die bij zijn staan samen op één regel; het logboek en de
   voorraad staan één keer per locatie. Knoppen zonder status (HACCP, derving, voorraad tellen) staan in het menu. */
function locKey(p){return p.loc.toLowerCase()}
function attention(){
  var A=[],now=new Date(),seenLog={};
  PLEKKEN.forEach(function(p){
    if(!SES.sees(p.key))return;
    var s=summary(p),who=p.loc+' · '+p.area;
    s.check.forEach(function(c){if(c.st==='laat')A.push(['bad',who,'Checklijst '+c.l.name+' te laat','checklijst/?p='+p.key])});
    if(s.temp&&s.temp.bad)A.push(['bad',who,n(s.temp.bad,'koeling','koelingen')+' te warm',p.key+'/']);
    if(s.park){var k=s.park,now2=k.act+k.out+(k.key==='nu'?1:0);
      if(k.bad)A.push(['bad',who,'Parkeren: '+n(k.bad,'punt','punten')+' met actie nodig','parkeren/?p='+p.key+'#controle']);
      if(k.key==='gemist')A.push(['bad',who,'Sleutelcontrole garage niet gedaan','parkeren/?p='+p.key+'#controle']);
      if(now2)A.push(['warn',who,'Parkeren: '+n(now2,'punt','punten')+' voor vandaag','parkeren/?p='+p.key+'#controle'])}
    if(s.kamers){var r=s.kamers;
      if(r.late)A.push(['bad',who,'Kamerborg: '+r.late+' te laat terugbetaald','kamerborg/?p='+p.key]);
      if(r.dep)A.push(['warn',who,'Kamerborg: '+r.dep+' vandaag terugbetalen','kamerborg/?p='+p.key]);
      if(r.low)A.push(['warn',who,'Kamercontrole: '+n(r.low,'kamer','kamers')+' met aandachtspunten','kamercontrole/?p='+p.key])}
    var lk=p.logVan||(p.log?p.key:'');
    if(lk&&!seenLog[lk]&&window.DV_LOGBOEK){seenLog[lk]=1;var g=window.DV_LOGBOEK.state(D.logboek,lk,now);
      if(g.urgent)A.push(['bad',p.loc,'Logboek: '+g.urgent+' dringend','logboek/?p='+p.key])}
  });
  return A.filter(function(x){return x[0]==='bad'}).concat(A.filter(function(x){return x[0]==='warn'}));
}
/* voortgang van vandaag: afgevinkte taken van de daglijsten plus de gemeten koelingen */
function progress(s){
  var d=0,t=0;
  s.check.forEach(function(c){if(c.l.freq==='dag'){d+=c.p.done;t+=c.p.total}});
  if(s.temp&&s.temp.set){d+=s.temp.done;t+=s.temp.total}
  return t?Math.round(d/t*100):null;
}
function rowStatus(s){
  if(s.bad)return pill('bad','Actie nodig');
  var parts=[],todo=s.check.filter(function(c){return c.l.freq==='dag'&&(c.st==='bezig'||c.st==='open')}).length+(s.rem&&!s.rem.done?1:0);
  if(todo)parts.push(n(todo,'lijst','lijsten')+' open');
  if(s.temp&&s.temp.set&&s.temp.done<s.temp.total)parts.push(s.temp.done+'/'+s.temp.total+' °C');
  if(s.kamers&&s.kamers.today<s.kamers.doel)parts.push('kamers '+s.kamers.today+'/'+s.kamers.doel);
  if(s.park){var k=s.park.act+s.park.out+(s.park.key?1:0);if(k)parts.push('parkeren '+k)}
  return '<span class="ov-st">'+parts.map(function(x){return '<span>'+esc(x)+'</span>'}).join(' · ')+'</span>';
}
function weekLabel(w){return 'wk '+(+String(w).slice(6))}
function renderAll(){
  var h='<section class="stack"><div><h2>'+(SES.admin?'Management':esc(SES.label))+'</h2><span class="muted">'+esc(dayLabel(today()))+'</span></div>';
  if(!ready)return h+'<div class="card"><p class="muted">Overzicht laden…</p></div></section>';
  var A=attention();
  h+='<div class="card ov-att"><h3>Nu aandacht nodig</h3>'
    +(A.length?A.map(function(x){return '<a class="ov-arow" href="'+x[3]+'"><span class="ov-dot '+x[0]+'" aria-hidden="true"></span><b>'+esc(x[1])+'</b><span class="ov-what">'+esc(x[2])+'</span><span class="menu-go" aria-hidden="true">›</span></a>'}).join('')
      :'<p class="ov-allok"><span class="ov-dot good" aria-hidden="true"></span><span>Alles bij. Er is nu niets te laat of dringend.</span></p>')+'</div>';
  var LOCS=[];PLEKKEN.forEach(function(p){if(SES.sees(p.key)&&LOCS.indexOf(p.loc)<0)LOCS.push(p.loc)});
  h+='<div class="ov-locs">';
  LOCS.forEach(function(L){
    var ps=PLEKKEN.filter(function(p){return p.loc===L&&SES.sees(p.key)}),rows='',bij=[];
    ps.forEach(function(p){
      var s=summary(p);
      if(!s.open){bij.push(p.area);return}
      var pr=progress(s);
      rows+='<a class="ov-row" href="?p='+p.key+'"><b>'+esc(p.area)+'</b>'
        +(pr===null?'<span class="ov-bar ov-nobar"></span>':'<span class="ov-bar" role="img" aria-label="'+pr+'% gedaan"><i style="width:'+pr+'%"></i></span>')
        +rowStatus(s)+'<span class="menu-go" aria-hidden="true">›</span></a>';
    });
    if(bij.length)rows+='<p class="ov-bij"><span class="ov-dot good" aria-hidden="true"></span><span><span>Bij:</span> '+bij.map(esc).join(', ')+'</span></p>';
    /* logboek: één per locatie */
    var lp=ps.filter(function(p){return p.log})[0]||ps.filter(function(p){return p.logVan})[0],extra='';
    if(lp&&window.DV_LOGBOEK){var g=window.DV_LOGBOEK.state(D.logboek,lp.logVan||lp.key,new Date());
      extra+='<a class="ov-row ov-small" href="logboek/?p='+lp.key+'"><b>Logboek</b><span class="ov-st">'+(g.open?'<span>'+g.open+' open</span>'+(g.urgent?' · <span>'+g.urgent+' dringend</span>':''):'<span>Niets open</span>')+(g.fresh?' · <span>'+n(g.fresh,'nieuwe notitie','nieuwe notities')+'</span>':'')+'</span><span class="menu-go" aria-hidden="true">›</span></a>'}
    /* voorraad: wanneer er voor het laatst geteld is (alleen management) */
    var vp=ps.filter(function(p){return p.voorraad});
    if(SES.mgmt&&vp.length&&window.DV_KADE){
      var K=window.DV_KADE,lk=L.toLowerCase();
      var txt=vp.map(function(p){var dept=p.key.slice(p.key.indexOf('-')+1),dc=K.doneCounts(D.counts,lk,dept),last=dc[dc.length-1];
        return '<span>'+esc(p.area)+' '+(last?'geteld '+weekLabel(last.week):'nog niet geteld')+'</span>'}).join(' · ');
      extra+='<a class="ov-row ov-small" href="'+(SES.inkoop?'overzicht/?loc='+lk:'voorraad/?p='+vp[0].key)+'"><b>Voorraad</b><span class="ov-st">'+txt+'</span><span class="menu-go" aria-hidden="true">›</span></a>';
    }
    h+='<div class="card ov-loc"><h3>'+esc(L)+' <span class="muted">· vandaag</span></h3>'+rows+(extra?'<div class="ov-extra">'+extra+'</div>':'')+'</div>';
  });
  return h+'</div></section>';
}
function render(){
  var p=PLEKKEN.filter(function(x){return x.key===VIEWKEY})[0];
  view.innerHTML=(p?renderPlek(p):SES.mgmt?renderAll():'<section class="stack"><div><h2>'+esc(SES.label)+'</h2></div></section>')
    +'<p class="muted startfoot">Ingelogd als <b>'+(SES.naam?'<span translate="no">'+esc(SES.naam)+'</span> · ':'')+esc(SES.label)+'</b>. <button type="button" class="linkbtn" id="uitloggen">Uitloggen of andere afdeling</button></p>';
}
view.addEventListener('click',function(ev){if(ev.target.closest('#uitloggen'))SES.logout()});
render();
if(window.claude&&window.claude.use)window.claude.use('db').then(function(db){
  if(!db)return;
  /* het laden controleert ook of de sessie nog geldig is: zo niet, dan komt het inlogscherm */
  COLS.forEach(function(c){
    db.collection(c).limit(1000).onSnapshot(function(qs){
      var o={};qs.docs.forEach(function(d){o[d.id]=d.data()});D[c]=o;got[c]=1;
      ready=COLS.every(function(x){return got[x]});render();
    });
  });
  setInterval(function(){if(!document.hidden)render()},60000);
});
})();
