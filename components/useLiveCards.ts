"use client";
import {useCallback,useEffect,useRef,useState} from 'react';
import type {CardState,CardAction} from '../lib/question-cards';
export function useLiveCards(slug:string,hostKey?:string){
 const [states,setStates]=useState<Record<string,CardState>>({}),[error,setError]=useState('');const latest=useRef(states);latest.current=states;
 const endpoint='/api/live/'+encodeURIComponent(slug)+'/cards';
 useEffect(()=>{if(hostKey==='')return;let cancelled=false,timer:ReturnType<typeof setTimeout>;const refresh=async()=>{try{const response=await fetch(endpoint,{headers:hostKey?{'x-host-key':hostKey}:{},cache:'no-store'});const data=await response.json();if(response.status===403&&hostKey){
   // The key this dashboard sends is dead (rotated away or never
   // valid): drop the stored copy — but only when the stored copy
   // IS the rejected key, so a stale link never wipes a good stored
   // key — and say so instead of retrying it every half second. The
   // dashboard page clears its in-memory key the same way when a
   // control POST is rejected.
   try{if(window.localStorage.getItem(`ttc-live-host-${slug}`)===hostKey)window.localStorage.removeItem(`ttc-live-host-${slug}`);}catch{}
  }
  if(!response.ok)throw new Error(data.error||'Unable to load card state.');
  if(!cancelled){
   // A key the server just accepted is proven: only now is it worth
   // keeping in this browser, so a key carried in the link is stored
   // for the next visit and an unproven one never overwrites a good
   // stored key.
   if(hostKey&&/^[a-f0-9]{64}$/.test(hostKey)){try{if(window.localStorage.getItem(`ttc-live-host-${slug}`)!==hostKey)window.localStorage.setItem(`ttc-live-host-${slug}`,hostKey);}catch{}}
   setStates(previous=>{const next=data.states as Record<string,CardState>;return JSON.stringify(previous)===JSON.stringify(next)?previous:next;});setError('');}}catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Unable to load cards.');}finally{if(!cancelled)timer=setTimeout(refresh,500);}};void refresh();return()=>{cancelled=true;clearTimeout(timer);};},[endpoint,hostKey,slug]);
 const command=useCallback(async(toolId:string,action:CardAction,text='')=>{if(!hostKey)throw new Error('Open the private dashboard from the builder.');const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-host-key':hostKey},body:JSON.stringify({toolId,action,text,version:latest.current[toolId]?.version??0})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Card action failed.');latest.current={...latest.current,[toolId]:data.state};setStates(latest.current);
  // Published-dashboard wheel draw (Yippee Ki Yay, Jessica,
  // 2026-12-22): the dashboard draws privately from a clip list
  // after a wheel spin and must read the drawn title from the
  // returned state to show it in the status box. Returning the
  // state lets the caller read it; callers that ignore the return
  // value are unaffected.
  return data.state as CardState;},[endpoint,hostKey]);
 return {states,command,error};
}
