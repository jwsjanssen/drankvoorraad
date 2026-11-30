/* De plekken (afdeling per locatie) en wat er per plek is. Gebruikt door het menu en de checklijsten.
   Een plek toevoegen: hier een regel erbij. temp:true = er is ook een temperatuurpagina (map <key>/);
   haccp:true = er zijn HACCP-registraties (leveringen, kerntemperaturen, terugkoelen, frituur);
   park:true = hier worden de parkeerplekken beheerd;
   log:true = deze plek heeft een logboek (logboek.js). */
window.DV_PLEKKEN=[
  {key:'floats-keuken',loc:'FLOATS',area:'Keuken',temp:true,haccp:true},
  {key:'floats-bar',loc:'FLOATS',area:'Bar',temp:true},
  {key:'floats-receptie',loc:'FLOATS',area:'Receptie',park:true,log:true},
  {key:'floats-housekeeping',loc:'FLOATS',area:'Housekeeping'},
  {key:'altstadt-keuken',loc:'ALTSTADT',area:'Keuken',temp:true,haccp:true},
  {key:'altstadt-bar',loc:'ALTSTADT',area:'Bar',temp:true}
];

/* Afdelingen en productcategorieën, gedeeld door de voorraad en de inkoop uit facturen.
   Een product zonder afdeling hoort bij de bar (zo is de drankvoorraad begonnen). */
window.DV_DEPTS=[
  {key:'bar',label:'Bar'},{key:'keuken',label:'Keuken'},{key:'housekeeping',label:'Housekeeping'},
  {key:'receptie',label:'Receptie'},{key:'algemeen',label:'Algemeen'}
];
window.DV_CATGROUPS=[
  {label:'Dranken',cats:['Tapbier','Flesbier','Alcoholvrij bier & kombucha','Fris & mixers','Water','Sappen & zuivel','Wijn wit','Wijn rosé','Wijn rood','Bubbels & dessertwijn','Gedistilleerd','Likeuren & aperitief','Koffie & thee','Siropen & bar']},
  {label:'Eten',cats:['Groente & fruit','Vlees & gevogelte','Vis & schaaldieren','Zuivel & eieren','Kaas','Brood & banket','Droogwaren & conserven','Oliën, sauzen & kruiden','Diepvries','Snacks & zoetwaren']},
  {label:'Non-food',cats:['Disposables & verpakking','Schoonmaak & hygiëne','Servies, glas & keukengerei','Kantoor & kassa','Gastenkamer & amenities','Onderhoud & techniek','Inventaris & apparatuur','Decoratie & bloemen','Overig']}
];
window.DV_CATS=[].concat.apply([],window.DV_CATGROUPS.map(function(g){return g.cats}));

/* Tijdvakken, gedeeld door de pop-ups en de overzichten. */
(function(){
function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function mins(t){var a=/^(\d{1,2}):(\d{2})/.exec(t||'');return a?+a[1]*60+ +a[2]:null}
/* Doorlopende taken (doorlopend.js): blokken van 30 minuten, de hele dag.
   check/<plek>.rem.items en checklog/<plek>_rt-<JJJJ-MM> {r:{<DD>:{<HHMM>:{v,at,by}}}} */
window.DV_DOORLOPEND={
  slot:function(d){var m=d.getMinutes()<30?0:30,hm=p2(d.getHours())+p2(m),day=ymd(d);return {day:day,hm:hm,key:day+'T'+hm,label:p2(d.getHours())+':'+p2(m)}},
  /* de punten die in dit blok gelden; een punt met from/to geldt alleen in dat deel van de dag */
  items:function(cfg,hm){
    var o=(cfg&&cfg.rem&&cfg.rem.items)||{},n=+hm.slice(0,2)*60+ +hm.slice(2);
    return Object.keys(o).map(function(id){var x=o[id]||{};return {id:id,text:x.text||'',info:x.info||'',from:x.from||'',to:x.to||'',ord:typeof x.ord==='number'?x.ord:999,gone:x.gone}})
      .filter(function(x){if(x.gone||!x.text)return false;var a=mins(x.from),b=mins(x.to);if(a===null||b===null)return true;return a<b?(n>=a&&n<b):(n>=a||n<b)})
      .sort(function(a,b){return a.ord-b.ord});
  },
  all:function(cfg){
    var o=(cfg&&cfg.rem&&cfg.rem.items)||{};
    return Object.keys(o).map(function(id){var x=o[id]||{};return {id:id,text:x.text||'',info:x.info||'',from:x.from||'',to:x.to||'',ord:typeof x.ord==='number'?x.ord:999,gone:x.gone}})
      .filter(function(x){return !x.gone&&x.text}).sort(function(a,b){return a.ord-b.ord});
  },
  docId:function(K,slot){return K+'_rt-'+slot.day.slice(0,7)},
  record:function(logs,K,slot){var d=logs[K+'_rt-'+slot.day.slice(0,7)],dd=d&&d.r&&d.r[slot.day.slice(8)];return (dd&&dd[slot.hm])||null},
  day:function(logs,K,day){var d=logs[K+'_rt-'+day.slice(0,7)];return (d&&d.r&&d.r[day.slice(8)])||{}}
};
/* Logboek (logboek.js): logboek/<plek>_<JJJJ-MM> {e:{<id>:{t,room,guest,text,action,dept,solved,to,urgent,by,f,done,reopen,gone}}}
   Bij het noteren kiest de medewerker of het is opgelost (solved). Een notitie staat open zolang ze niet is opgelost
   (of weer is opengezet). */
window.DV_LOGBOEK={
  entries:function(docs,K){
    var out=[];
    Object.keys(docs||{}).forEach(function(id){
      if(id.indexOf(K+'_')!==0)return;
      var e=(docs[id]||{}).e||{};
      Object.keys(e).forEach(function(k){
        var x=e[k];if(!x||x.gone||!x.t)return;
        var done=x.done&&x.done.at&&!(x.reopen&&x.reopen.at>x.done.at)?x.done:null;
        out.push({id:k,doc:id,t:x.t,room:x.room||'',guest:x.guest||'',text:x.text||'',action:x.action||'',dept:x.dept||'',by:x.by||'',to:Array.isArray(x.to)?x.to:[],urgent:!!x.urgent,
          done:done,reopen:x.reopen||null,open:!done&&(typeof x.solved==='boolean'||!!x.action),
          f:Object.keys(x.f||{}).map(function(i){var y=x.f[i]||{};return {id:i,t:y.t||'',by:y.by||'',text:y.text||''}}).filter(function(y){return y.text}).sort(function(a,b){return a.t<b.t?-1:a.t>b.t?1:0})});
      });
    });
    return out.sort(function(a,b){return a.t<b.t?1:a.t>b.t?-1:0});
  },
  /* het ochtendoverzicht loopt vanaf gisteren 07:00 */
  since:function(now){var d=new Date(now.getTime());d.setDate(d.getDate()-1);d.setHours(7,0,0,0);return d.toISOString()},
  state:function(docs,K,now){
    var es=this.entries(docs,K),s=this.since(now||new Date());
    return {open:es.filter(function(x){return x.open}).length,urgent:es.filter(function(x){return x.open&&x.urgent}).length,fresh:es.filter(function(x){return x.t>=s}).length};
  }
};
/* Sleutelcontrole van de garage (sleutels.js): per dienst, in het uur voor de dienstwissel.
   parklog/<plek>_sl-<JJJJ> {k:{<JJJJ-MM-DDTHH>:{ok,missing,note,at,by}}}, HH = het beginuur van de controle */
function mk(day,h){return {day:day,h:h,key:day+'T'+p2(h),label:p2(h)+':00–'+p2(h+1)+':00'}}
window.DV_SLEUTELTIJD={
  uren:[6,14,22],
  /* de laatste controle die begonnen is; open = het uur zelf loopt nog */
  slot:function(d){
    var h=d.getHours(),s=h>=22?22:h>=14?14:h>=6?6:null,day=ymd(d);
    if(s===null){var y=new Date(d.getTime());y.setDate(y.getDate()-1);day=ymd(y);s=22}
    var o=mk(day,s);o.open=h===s;return o;
  },
  prev:function(slot){
    if(slot.h===22)return mk(slot.day,14);
    if(slot.h===14)return mk(slot.day,6);
    var a=slot.day.split('-'),y=new Date(+a[0],+a[1]-1,+a[2],12);y.setDate(y.getDate()-1);return mk(ymd(y),22);
  },
  /* alle uitkomsten van een plek: {<JJJJ-MM-DDTHH>: uitkomst}. Een uitkomst op de datum alleen is van voor
     de indeling per dienst en telt als de avondcontrole. */
  all:function(logs,K){
    var o={};
    Object.keys(logs||{}).forEach(function(id){
      if(id.indexOf(K+'_sl-')!==0)return;
      var k=(logs[id]||{}).k||{};
      Object.keys(k).forEach(function(x){if(!k[x])return;if(/^\d{4}-\d{2}-\d{2}$/.test(x))o[x+'T22']=o[x+'T22']||k[x];else if(/^\d{4}-\d{2}-\d{2}T\d{2}$/.test(x))o[x]=k[x]});
    });
    return o;
  }
};
})();

