import type { Point } from './model';
export const routeKinds = ['Marítima','Ferroviaria','Carretera','Oleoducto','Gasoducto','Eléctrica','Otra'] as const;
export type TradeRoute = {id:string; name:string; kind:typeof routeKinds[number]; points:Point[]; source:string; resource:string; capacity?:number; unit:string; status:'operativa'|'restringida'|'interrumpida'|'desconocida'; from:string; to:string; chokepoints:number[]};
export function routeDistance(points:Point[]) {const rad=Math.PI/180; return points.slice(1).reduce((sum,b,i)=>{const a=points[i];const h=Math.sin((b.latitude-a.latitude)*rad/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((b.longitude-a.longitude)*rad/2)**2;return sum+6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));},0);}
