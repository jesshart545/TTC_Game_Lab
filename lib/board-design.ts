import type { GameTool, ProjectAsset } from './project';
export type BoardArea={id:string;label:string;x:number;y:number;width:number;height:number;controlId?:string};
export function mediaKind(asset:ProjectAsset):'image'|'video'|'audio'|'unknown'{
 const value=(asset.type+' '+asset.name+' '+(asset.url||'').split('?')[0]).toLowerCase();
 if(value.includes('video')||/\.(mp4|webm|mov)(?:$|\s)/.test(value))return 'video';
 if(value.includes('image')||/\.(png|jpe?g|webp|gif|avif|svg)(?:$|\s)/.test(value))return 'image';
 if(value.includes('audio')||/\.(mp3|wav|ogg)(?:$|\s)/.test(value))return 'audio';
 return 'unknown';
}
export function boardAreas(tool:GameTool):BoardArea[]{
 if(!Array.isArray(tool.config.areas))return [];
 const bound=(value:unknown,fallback:number,min:number,max:number)=>{const n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback;};
 return tool.config.areas.map((a:any,i:number)=>{const x=bound(a.x,5,0,99),y=bound(a.y,5,0,99);return {id:String(a.id||'area-'+i),label:String(a.label||a.name||'Game space'),x,y,width:bound(a.width,20,1,100-x),height:bound(a.height,15,1,100-y),controlId:String(a.controlId||'')};});
}
// The word a letter board is playing, in capitals with single spaces
// (Jessica, 2026-12-13, from the real Wheel of Fortune board she
// showed: the board is a grid of tiles for a whole phrase, not a
// single row). Falls back to MYSTERY so a board never renders empty.
export function boardWord(tool:GameTool):string{
 const raw=String(tool.config.sampleWord||tool.config.word||"").toUpperCase().replace(/[^A-Z ]+/g," ").replace(/\s+/g," ").trim();
 return raw||"MYSTERY";
}
export function boardCategory(tool:GameTool):string{
 return String(tool.config.category||"MYSTERY WORD").toUpperCase();
}
export type BoardTile={id:string;letter:string;revealed:boolean;isGap:boolean;row:number;col:number};
// The board as the real show lays it out: the phrase packed into rows
// (at most 14 cells wide, the real board's width), words kept whole
// on a row, word gaps as blank cells. Tiles are generated from the
// WORD, so they always render — a board never again shows an empty
// box because its saved areas went missing. Revealed state comes
// from the saved areas when they match the word letter-for-letter
// (the reveal flow writes area labels); a stale or missing areas
// list just means every tile starts hidden, never absent.
export function boardTiles(tool:GameTool):{rows:BoardTile[][];cols:number}{
 const word=boardWord(tool);
 const areas=boardAreas(tool);
 const letters=word.replace(/ /g,"");
 const useAreas=areas.length===letters.length;
 const words=word.split(" ").filter(Boolean);
 const MAX_COLS=14;
 const rows:string[][]=[];
 let cur:string[]=[];
 for(const w of words){
  const ls=w.split("");
  if(cur.length&&cur.length+1+ls.length>MAX_COLS){rows.push(cur);cur=[];}
  if(cur.length)cur.push(" ");
  cur.push(...ls);
 }
 if(cur.length)rows.push(cur);
 if(!rows.length)rows.push(["M","Y","S","T","E","R","Y"]);
 let letterIdx=0;
 const tileRows=rows.map((row,r)=>row.map((ch,c)=>{
  if(ch===" ")return{id:`gap-${r}-${c}`,letter:"",revealed:false,isGap:true,row:r,col:c} as BoardTile;
  const area=useAreas?areas[letterIdx]:undefined;
  // A tile is revealed only when its area carries a real letter.
  // Hidden areas are "_" in the template, but placement writes ""
  // for them — both mean hidden, and only a letter counts as shown,
  // so an empty label never flips a tile white with no letter on it.
  const revealed=!!area&&/^[A-Z]$/.test(String(area.label||"").toUpperCase());
  const tile={id:`tile-${r}-${c}`,letter:revealed?String(area!.label).toUpperCase():ch,revealed,isGap:false,row:r,col:c} as BoardTile;
  letterIdx++;
  return tile;
 }));
 const cols=Math.max(...tileRows.map(r=>r.length),1);
 return{rows:tileRows,cols};
}
