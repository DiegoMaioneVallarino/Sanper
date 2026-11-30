import type { TradeRoute } from './routes';
import type { EntityProperty } from '../../atlas/entityState';
export type Point = { latitude: number; longitude: number; countryCode: string | null };
export const kinds = ['Empresa','Institución','Recurso','Infraestructura'] as const;
export type Kind = typeof kinds[number];
export type Marker = Point & {id:string; name:string; kind:Kind; source:string; description?:string; sources?:string[]; updatedAt?:string};
export type Connection = {id:string; from:string; to:string; label:string; source:string; sources?:string[]; direction?:"directed"|"mutual"; resource?:string; quantity?:number; unit?:string; intensity?:number; validFrom?:string; validTo?:string; notes?:string; updatedAt?:string};
export type Workspace = {routesVisible:boolean; routes:TradeRoute[]; events:boolean; capitals:boolean; entities:boolean; links:boolean; markers:Marker[]; connections:Connection[]; countryProfiles?:Record<string,{description:string;sources:string[];updatedAt:string}>; entityProperties?:Record<string,EntityProperty[]>};
export const initial:Workspace = {routesVisible:true,routes:[],events:true,capitals:true,entities:true,links:true,markers:[],connections:[]};
export function loadWorkspace():Workspace {
  try { const raw=localStorage.getItem('sanper-map-workspace-v1'); return raw ? {...initial,...JSON.parse(raw)} : initial; } catch {return initial;}
}
export function validSource(value:string) {try {return ['https:','http:'].includes(new URL(value).protocol);} catch{return false;}}
