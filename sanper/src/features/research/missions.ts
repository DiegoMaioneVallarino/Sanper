import type { Workspace } from '../global-map/workspace/model';
import { validSource } from '../global-map/workspace/model';
import { currentObservation } from '../atlas/entityState';
export type Mission = {id:string; title:string; detail:string; territory:string|null; href:string; priority:number; xp:number; category:string};
export type ResearchEvent = {id:string; title:string; countries:{countryCode:string}[]};
export function generateMissions(w:Workspace, events:ResearchEvent[], links:{eventId:string}[], countries:string[], now=Date.now()):Mission[]{
 const result:Mission[]=[];
 const add=(id:string,title:string,detail:string,territory:string|null,href:string,priority:number,xp:number,category:string)=>result.push({id,title,detail,territory,href,priority,xp,category});
 const atlas=(id:string)=>`/atlas?id=${encodeURIComponent(id)}`;
 const documented=(sources:string[])=>sources.some(validSource);
 const entities=[...countries.map(c=>({id:`country:${c}`,name:c,code:c,sources:w.countryProfiles?.[c]?.sources??[],kind:'País'})),...w.markers.map(m=>({id:m.id,name:m.name,code:m.countryCode,sources:[m.source,...(m.sources??[])],kind:m.kind}))];
 for(const e of entities){const props=w.entityProperties?.[e.id]??[];
 if(!documented(e.sources))add(`source:${e.id}`,`Documentar ${e.name}`,'Añade una fuente HTTP(S) a su ficha.',e.code,atlas(e.id),2,10,'Fuentes');
 if(!props.length)add(`properties:${e.id}`,`Caracterizar ${e.name}`,'Registra al menos una propiedad relevante.',e.code,atlas(e.id),2,15,'Propiedades');
 for(const p of props){const obs=currentObservation(p);if(!obs||!validSource(obs.source)|| (p.kind!=='attribute'&&now-Date.parse(obs.date)>180*86400000))add(`observation:${e.id}:${p.id}`,`Actualizar ${e.name}: ${p.name}`,'Añade una observación documentada y reciente.',e.code,atlas(e.id),3,15,'Observaciones');
 if(p.kind==='resource'&&!w.connections.some(c=>((c.to===e.id&&['Suministra a','Exporta hacia'].includes(c.label))||(c.from===e.id&&['Importa desde','Depende de'].includes(c.label)))&&c.resource?.trim().toLowerCase()===p.name.trim().toLowerCase()))add(`supplier:${e.id}:${p.id}`,`Investigar suministro de ${p.name}`,'Documenta un proveedor si existe; la ausencia de datos no demuestra dependencia.',e.code,atlas(e.id),2,20,'Relaciones');}
 if(e.kind==='Infraestructura'&&!w.routes.some(r=>r.from===e.id||r.to===e.id))add(`route:${e.id}`,`Investigar rutas de ${e.name}`,'Vincula una ruta física si corresponde.',e.code,'/global',2,20,'Rutas');
 }
 for(const c of w.connections)if(!documented([c.source,...(c.sources??[])]))add(`relation:${c.id}`,`Documentar relación: ${c.label}`,'Incorpora una fuente a la relación.',entities.find(e=>e.id===c.from)?.code??null,atlas(c.from),3,15,'Relaciones');
 for(const r of w.routes)if(!validSource(r.source)||r.status==='desconocida')add(`route-review:${r.id}`,`Investigar ${r.name}`,'Documenta la fuente y el estado operativo si se conocen.',r.points[0]?.countryCode??null,'/global',3,20,'Rutas');
 for(const e of events)if(!links.some(l=>l.eventId===e.id))add(`event:${e.id}`,`Vincular ${e.title}`,'Identifica participantes o elementos afectados con evidencia.',e.countries[0]?.countryCode??null,`/evento/${encodeURIComponent(e.id)}?tab=entidades`,3,20,'Acontecimientos');
 return result.sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id));
}
