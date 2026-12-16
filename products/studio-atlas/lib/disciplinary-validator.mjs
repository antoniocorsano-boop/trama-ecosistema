// R12.3: schema chiuso dei dati disciplinari, solo laboratorio.
const owns=(o,k)=>Object.hasOwn(o,k);
function validatePath(p,legacy=false){
 const fail=()=>{throw Error('Payload disciplinare non valido')};
 const req=x=>{if(!x)fail()};
 const obj=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>owns(o,k));
 const str=(s,n=1200)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s);
 const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
 const arr=(v,min,max)=>Array.isArray(v)&&v.length>=min&&v.length<=max;
 const coord=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
 req(obj(p,['id','key','title','classe','theme','publication','lessons','meta','pics','extra']));
 req(typeof p.id==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(p.id));
 req(typeof p.key==='string'&&/^[a-z0-9][a-z0-9.-]{0,127}$/.test(p.key)&&p.key.startsWith('atlas.'+p.id+'.'));
 req(str(p.title,160)&&typeof p.classe==='string'&&/^TECNOLOGIA · [123]ª$/.test(p.classe)&&['ENERGIA','CONSUMI','ATLAS'].includes(p.theme));
 req(obj(p.publication,['status','arenaRef','revision','schemaVersion'])&&p.publication.schemaVersion===1&&p.publication.status==='candidate'&&p.publication.arenaRef===null&&str(p.publication.revision,80));
 req(arr(p.lessons,1,30));const n=p.lessons.length;
 req(arr(p.meta,n,n)&&arr(p.extra,n,n)&&arr(p.pics,n+1,n+1));
 for(const l of p.lessons){req(arr(l,7,7)&&str(l[0],160)&&str(l[1])&&str(l[3])&&str(l[6],2000));const open=!legacy&&Array.isArray(l[4])&&l[4].length===0&&l[5]===null;req(open?(l[2]===''||str(l[2],6000)):(str(l[2],6000)&&arr(l[4],2,8)&&l[4].every(a=>str(a,500))&&int(l[5],0,l[4].length-1)));}
 for(const m of p.meta){req(obj(m,['art','tag','question','points'])&&['valle','vento','luce','aula','immagine'].includes(m.art)&&str(m.tag,80)&&str(m.question,300)&&arr(m.points,0,20));for(const q of m.points)req(arr(q,4,4)&&str(q[0],120)&&str(q[1])&&coord(q[2])&&coord(q[3]));}
 let total=0;
 for(const [i,pic] of p.pics.entries()){if(pic===null){req(!legacy&&(i===n||p.meta[i].points.length===0));continue;}req(arr(pic,2,2)&&str(pic[1],1000)&&typeof pic[0]==='string'&&pic[0].length<=4_000_000);const re=legacy?/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/:/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;req(re.test(pic[0]));total+=pic[0].length;req(total<=16_000_000);}
 for(const stage of p.extra){req(arr(stage,0,20));for(const b of stage){req(arr(b,2,12));const [type,...v]=b;switch(type){
 case 'Glossario':req(arr(v,2,2)&&str(v[0],120)&&str(v[1],2000));break;
 case 'Paragrafo':req(arr(v,1,1)&&str(v[0],6000));break;
 case 'Confronto':req(arr(v,1,1)&&arr(v[0],2,8)&&v[0].every(x=>arr(x,2,2)&&str(x[0],160)&&str(x[1],2000)));break;
 case 'SchedaLavoro':req(arr(v,3,3)&&str(v[0],160)&&str(v[1],200)&&arr(v[2],1,12)&&v[2].every(x=>arr(x,3,3)&&str(x[0],160)&&str(x[1],2000)&&int(x[2],1,5)));break;
 case 'Sintesi':case 'Riscontro':req(arr(v,1,1)&&str(v[0],2000));break;
 case 'Catena':req(arr(v,2,10)&&v.every(x=>str(x,160)));break;
 case 'Esperimento':req(arr(v,4,4)&&str(v[0],160)&&int(v[1],1,100000)&&int(v[2],1,100)&&int(v[3],0,v[2]));break;
 case 'BilancioMateria':req(arr(v,8,8)&&str(v[0],160)&&int(v[1],1,10000)&&str(v[2],80)&&str(v[3],80)&&int(v[4],0,100)&&int(v[5],v[4],100)&&int(v[6],v[4],v[5])&&int(v[7],1,100)&&(v[5]-v[4])%v[7]===0&&(v[6]-v[4])%v[7]===0);break;
 case 'Classificazione':req(arr(v,3,3)&&str(v[0],160)&&arr(v[1],2,8)&&v[1].every(x=>str(x,120))&&arr(v[2],1,12)&&v[2].every(q=>arr(q,2,2)&&str(q[0],300)&&int(q[1],0,v[1].length-1)));break;
 default:fail();
 }}}
 return true;
}
function registerPath(p,legacy=false){validatePath(p,legacy);if(atlasCatalog.some(x=>x.id===p.id||x.key===p.key))throw Error('Identità duplicata');atlasCatalog.push(p);}

export { validatePath };
