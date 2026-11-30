import type {Workspace} from '../global-map/workspace/model';
import {validSource} from '../global-map/workspace/model';
import type {EventEntityLink} from '../events/components/EventEntityLinks';
export type Status='pending'|'disputed'|'verified'|'rejected';
export type Claim={id:string;owner:string;title:string;kind:string;href:string;sources:string[];snapshot:string;conflict:boolean};
export type Decision={id:string;claimId:string;snapshot:string;status:Exclude<Status,'pending'>;reason:string;source:string;date:string};
const key='sanper-verification-v1';
export function readDecisions():Decision[]{try{const x=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(x)?x:[];}catch{return [];}}
export function saveDecision(d:Decision){localStorage.setItem(key,JSON.stringify([...readDecisions(),d]));}
export function statusOf(c:Claim,history:Decision[]):Status{ return [...history].reverse().find(d=>d.claimId===c.id&&d.snapshot===c.snapshot)?.status??(c.conflict?'disputed':'pending'); }
export function claims(w:Workspace,links:EventEntityLink[]):Claim[]{const out:Claim[]=[];const atlas=(id:string)=>`/atlas?id=${encodeURIComponent(id)}`;const add=(id:string,owner:string,title:string,kind:string,href:string,sources:string[],data:unknown,conflict=false)=>out.push({id,owner,title,kind,href,sources:[...new Set(sources.filter(validSource))],snapshot:JSON.stringify(data),conflict});
for(const m of w.markers)add(`entity:${m.id}`,m.id,m.name,'Entidad',atlas(m.id),[m.source,...(m.sources??[])],m);
for(const [code,p] of Object.entries(w.countryProfiles??{}))add(`country:${code}`,`country:${code}`,code,'Perfil territorial',atlas(`country:${code}`),p.sources,p);
for(const [owner,props] of Object.entries(w.entityProperties??{}))for(const p of props)for(const o of p.observations){const conflict=p.observations.some(x=>x.id!==o.id&&x.date===o.date&&x.value!==o.value);add(`obs:${owner}:${p.id}:${o.id}`,owner,`${p.name}: ${String(o.value)} ${p.unit} (${o.date})`,'Observación',atlas(owner),[o.source],{o,name:p.name,unit:p.unit,kind:p.kind,valueType:p.valueType,conflict},conflict);}
for(const c of w.connections)add(`relation:${c.id}`,c.from,c.label+' · '+c.from+' → '+c.to,'Relación',atlas(c.from),[c.source,...(c.sources??[])],c);
for(const r of w.routes)add(`route:${r.id}`,r.from,r.name,'Ruta','/global',[r.source],r);
for(const l of links)add(`link:${l.id}`,l.target.owner??l.target.id,`${l.eventTitle} · ${l.role} · ${l.effect}`,'Vínculo',`/evento/${encodeURIComponent(l.eventId)}?tab=entidades`,[l.source],l);
return out;}
export const statusLabels:Record<Status,string>={pending:'Pendiente',disputed:'Controvertido',verified:'Verificado localmente',rejected:'Rechazado localmente'};
