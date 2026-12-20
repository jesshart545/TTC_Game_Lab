import type {YouTubePlacement} from './youtube';
const bound=(value:number,min:number,max:number)=>Number.isFinite(value)?Math.max(min,Math.min(max,value)):min;
export function normalizePlacement(p:YouTubePlacement):YouTubePlacement{
 const width=bound(p.width,1,100),height=bound(p.height,1,100);
 return {width,height,x:bound(p.x,0,100-width),y:bound(p.y,0,100-height)};
}
export function movePlacement(p:YouTubePlacement,dx:number,dy:number){return normalizePlacement({...p,x:p.x+dx,y:p.y+dy});}
export function resizePlacement(p:YouTubePlacement,dx:number,dy:number){return {...p,width:bound(p.width+dx,1,100-p.x),height:bound(p.height+dy,1,100-p.y)};}
/** Perimeter handles, like the demo video: the four corners and the
 *  four edge midpoints. Dragging a handle moves only the edge(s) it
 *  sits on — the opposite edge stays put — so the item resizes from
 *  that side. dx/dy are percent of the 1920x1080 canvas. The box is
 *  kept at least 1% on a side and inside the canvas. */
export type ResizeHandle="nw"|"n"|"ne"|"e"|"se"|"s"|"sw"|"w";
export function resizePlacementFromHandle(p:YouTubePlacement,handle:ResizeHandle,dx:number,dy:number):YouTubePlacement{
 let left=p.x,top=p.y,right=p.x+p.width,bottom=p.y+p.height;
 if(handle.includes("w"))left+=dx;
 if(handle.includes("e"))right+=dx;
 if(handle.includes("n"))top+=dy;
 if(handle.includes("s"))bottom+=dy;
 if(right-left<1){if(handle.includes("w"))left=right-1;else right=left+1;}
 if(bottom-top<1){if(handle.includes("n"))top=bottom-1;else bottom=top+1;}
 left=bound(left,0,99);right=bound(right,left+1,100);
 top=bound(top,0,99);bottom=bound(bottom,top+1,100);
 return {x:left,y:top,width:right-left,height:bottom-top};
}
export function toolShapePlacement(p:YouTubePlacement,shape:string){
 if(shape!=='circle')return normalizePlacement(p);
 const width=Math.min(p.width,p.height*1080/1920,56.25);
 return normalizePlacement({...p,width,height:width*1920/1080});
}
