import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { loadWorkspace, kinds, validSource } from '../global-map/workspace/model';
import type { Kind, Workspace } from '../global-map/workspace/model';
import { MAP_REGIONS } from '../global-map/config/mapRegions';
import { worldCapitals } from '../global-map/data/worldCapitals';
import { countryName } from '../events/play/plays';
import './atlas.css';
import { EntityStatePanel } from './EntityStatePanel';

const codes = [...new Set(Object.values(MAP_REGIONS).flat().map(c=>c.toUpperCase()))];
const normalize = (s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function AtlasPage(){
 const [params,setParams]=useSearchParams();
 const [world,setWorld]=useState(loadWorkspace);
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('all');
 const [region,setRegion]=useState('all');
 const [error,setError]=useState('');
 const id=params.get('id');
 const country=id?.startsWith('country:')?id.slice(8):null;
 const marker=world.markers.find(m=>m.id===id);
 const profile=country?world.countryProfiles?.[country]:undefined;
 const entries=[...codes.map(code=>({id:`country:${code}`,name:countryName(code),kind:'País',code})),...world.markers.map(m=>({id:m.id,name:m.name,kind:m.kind,code:m.countryCode}))];
 const visible=entries.filter(e=>(filter==='all'||e.kind===filter)&&(region==='all'||e.code===region)&&normalize(`${e.name} ${e.code??''}`).includes(normalize(query))).sort((a,b)=>a.name.localeCompare(b.name,'es'));
 const selected=entries.find(e=>e.id===id);
 function save(next:Workspace){try{localStorage.setItem('sanper-map-workspace-v1',JSON.stringify(next));setWorld(next);setError('');return true;}catch{setError('No se pudo guardar. Conserva el borrador e inténtalo nuevamente.');return false;}}
 return <main className="atlas-page"><header><small>SANPER / CONOCIMIENTO COLECTIVO</small><h1>Atlas de entidades</h1><p>Explora y documenta las estructuras del mundo.</p><Link to="/global">← Volver al mapa</Link></header>
 <div className="atlas-metrics"><div><strong>{codes.length}</strong> Territorios del catálogo</div><div><strong>{world.markers.length}</strong> Entidades propuestas</div><div><strong>{world.connections.length}</strong> Conexiones locales</div></div>
 <div className="atlas-layout"><aside><input aria-label="Buscar entidades" placeholder="Buscar nombre o código…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Tipo" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todos los tipos</option>{['País',...kinds].map(k=><option key={k}>{k}</option>)}</select><select aria-label="Territorio" value={region} onChange={e=>setRegion(e.target.value)}><option value="all">Todos los territorios</option>{[...codes].sort((a,b)=>countryName(a).localeCompare(countryName(b),'es')).map(c=><option key={c} value={c}>{countryName(c)}</option>)}</select><small>{visible.length} resultados</small><div className="atlas-list">{visible.map(e=><button key={e.id} aria-pressed={id===e.id} onClick={()=>{setParams({id:e.id});setError('');}}><strong>{e.name}</strong><small>{e.kind} · {e.code??'Sin territorio'}</small></button>)}{!visible.length&&<p>No hay coincidencias.</p>}</div></aside>
 <section className="atlas-detail">{error&&<p role="alert">{error}</p>}{selected?<><small>{selected.kind} / {country?'Catálogo territorial':'Propuesta local sin verificar'}</small><h2>{selected.name}</h2>{marker&&<p>{marker.latitude.toFixed(3)}, {marker.longitude.toFixed(3)} · {marker.countryCode?countryName(marker.countryCode):'Sin territorio'}</p>}{country&&<p>{worldCapitals.find(c=>c.countryCode===country)?.city??'Capital no incluida en el catálogo local'}</p>}
 <ProfileEditor key={selected.id} name={selected.name} kind={marker?.kind} description={marker?.description??profile?.description??''} sources={marker?[...new Set([marker.source,...(marker.sources??[])])]:profile?.sources??[]} onSave={(name,kind,description,sources)=>{const updatedAt=new Date().toISOString();return marker&&kind?save({...world,markers:world.markers.map(m=>m.id===marker.id?{...m,name,kind,description,source:sources[0],sources,updatedAt}:m)}):country?save({...world,countryProfiles:{...world.countryProfiles,[country]:{description,sources,updatedAt}}}):false;}}/>
 <EntityStatePanel key={selected.id} properties={world.entityProperties?.[selected.id]??[]} onSave={next=>save({...world,entityProperties:{...world.entityProperties,[selected.id]:next}})}/>
 <h3>{country?'Entidades en el territorio':'Relaciones registradas'}</h3>{country?world.markers.filter(m=>m.countryCode===country).map(m=><button className="atlas-related" key={m.id} onClick={()=>setParams({id:m.id})}>{m.name} · {m.kind}</button>):world.connections.filter(c=>c.from===id||c.to===id).map(c=>{const other=world.markers.find(m=>m.id===(c.from===id?c.to:c.from));return <div className="atlas-relation" key={c.id}><button className="atlas-related" disabled={!other} onClick={()=>other&&setParams({id:other.id})}>{c.from===id?'→':'←'} {c.label} · {other?.name??'Entidad no disponible'}</button>{validSource(c.source)&&<a href={c.source} target="_blank" rel="noreferrer">Fuente</a>}</div>;})}
 {!(country?world.markers.some(m=>m.countryCode===country):world.connections.some(c=>c.from===id||c.to===id))&&<p>No hay registros relacionados todavía.</p>}
 <Link to={country?(worldCapitals.some(c=>c.countryCode===country)?`/global?country=${country}`:"/global"):`/global?entity=${encodeURIComponent(selected.id)}`}>Consultar en el mapa →</Link></>:<><h2>Selecciona una entidad</h2><p>Consulta sus fuentes, descripción y conexiones. Para incorporar nuevas entidades, utiliza el mapa.</p><Link to="/global?newEntity=1">+ Registrar entidad en el mapa</Link></>}</section></div></main>;
}
function ProfileEditor({name,kind,description,sources,onSave}:{name:string;kind?:Kind;description:string;sources:string[];onSave:(name:string,kind:Kind|undefined,description:string,sources:string[])=>boolean}){
 const [n,setN]=useState(name),[k,setK]=useState(kind),[d,setD]=useState(description),[s,setS]=useState(sources.join('\n')),[saved,setSaved]=useState(false);
 const urls=[...new Set(s.split('\n').map(v=>v.trim()).filter(Boolean))];
 const valid=!!n.trim()&&urls.every(validSource)&&(!kind||urls.length>0)&&(!d.trim()||urls.length>0);
 return <form className="atlas-form" onChange={()=>setSaved(false)} onSubmit={e=>{e.preventDefault();if(valid)setSaved(onSave(n.trim(),k,d.trim(),urls));}}>{kind&&<><label>Nombre<input value={n} onChange={e=>setN(e.target.value)}/></label><label>Tipo<select value={k} onChange={e=>setK(e.target.value as Kind)}>{kinds.map(x=><option key={x}>{x}</option>)}</select></label></>}<label>Descripción documentada<textarea rows={4} value={d} onChange={e=>setD(e.target.value)}/></label><label>Fuentes (una URL por línea)<textarea rows={3} value={s} onChange={e=>setS(e.target.value)}/></label>{!valid&&<small>Introduce un nombre válido y fuentes HTTP(S) para documentar la información.</small>}<div>{sources.filter(validSource).map(u=><a key={u} href={u} target="_blank" rel="noreferrer">{u}</a>)}</div><button disabled={!valid}>Guardar propuesta local</button>{saved&&<small role="status">Cambios guardados localmente.</small>}</form>;
}
