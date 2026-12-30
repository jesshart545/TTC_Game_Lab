"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {overlayAssetStyle} from "./OverlayAsset";
import {runSequence,loadSequenceProgress,saveSequenceProgress,isBackgroundMuteSequence,sequenceDrivesCard,type SequenceProgress} from "../lib/sequences";
import type { Project, ProjectEvent, GameTool, ProjectAsset } from "../lib/project";
import {controlConnectionError} from "../lib/control-connections";
import {mediaKind} from "../lib/board-design";
import {WheelDisplay,DiceDisplay,CoinDisplay,PlinkoDisplay,HigherLowerDisplay,CliffhangerDisplay,wheelColors,wheelVariant} from "./ChanceTools";
import CityCrimeSceneOverlay from "./CityCrimeSceneOverlay";
import {nextCoinPhase,type CoinPhase} from "../lib/coin-cycle";
import {timerAction,timerTransition,singleTimerTool,timerVideoSrc,type TimerState,type TimerVideoTarget} from "../lib/timer-controls";
import TimerVideo from "./TimerVideo";
import {coinOutcome} from "../lib/coin-toss";
import {BoardSurface} from "./BoardDesigner";
import {GameInfoOverlay, DYNAMITE_BOX} from './GameInfoTools';
import {infoTypes} from '../lib/game-tools';
import {plinkoBoardArtUrl} from '../lib/plinko-art';
import {chanceArtUrl,wheelFaceArtUrl} from '../lib/chance-art';
import {toolShowsTitle,toolTitle} from '../lib/tool-style';
import QuestionCards,{FittedCard,StyledTimer} from './QuestionCards';
import {cardControl,cardPhase,cardTransition,drawProducedContent,freshCardState,isAnyCardShowing,isCardTool,isQuestionCardFrameVisible,questionPool,scrubCardState,type CardState,type CardAction} from '../lib/question-cards';
import { yippeeWheelDrawTarget } from '../lib/yippee-wheel-draw';
import { YIPPEE_KI_YAY_PROJECT_ID } from '../lib/project';
import {bankTransition,freshBankState,type BankAction,type BankState} from '../lib/bank';
import {djTransition,freshDjState,deckTrackKeys,type DjAction,type DjState} from '../lib/dj-deck';
import {soundBoardTransition,freshSoundBoardState,soundVolume,type SoundBoardAction,type SoundBoardState} from '../lib/sound-board';
import CompositionPlayer, { defaultOverlayResult } from "./CompositionPlayer";
import { toolStyle, ToolArtwork, overlayToolPlacement } from "./GameToolEditor";
import {isDefaultOverlayResult} from "../lib/build-controls";
import {playWithSound} from "../lib/audio-unlock";

type Run = { timerState?:TimerState; coinPhase?:CoinPhase; exitingAt?:number; spinNumber?:number; wheelPaused?:boolean; id: number; at: number; control: ProjectEvent; tool?: GameTool; asset?: ProjectAsset; compositionId?: string; message?: string; result?: string; question?: Record<string, unknown>; reveal?: boolean };

/** The timer video the runtime hands to the frame and the clip
 *  card (Jessica, 2026-12-20): the video for the host's chosen
 *  value and spot, with the running state the video element reads
 *  to play, pause, and resume. Null for every project but Yippee
 *  Ki Yay, which is the only one with timer videos. */
export type RuntimeTimerVideo = { toolId: string; target: TimerVideoTarget; seconds: number; running: boolean; remaining: number; at: number; visible: boolean; src: string };
export function useRuntimeActions(project: Project | null,onCardStates?:(states:Record<string,CardState>)=>void,onDashboardAction?:(control:ProjectEvent)=>void,onTimerExpired?:(toolId:string)=>void,onWheelDrawn?:(line:string)=>void) {
  const dashboardCallback=useRef(onDashboardAction);dashboardCallback.current=onDashboardAction;
  const wheelDrawnCallback=useRef(onWheelDrawn);wheelDrawnCallback.current=onWheelDrawn;
  const timerExpiredCallback=useRef(onTimerExpired);timerExpiredCallback.current=onTimerExpired;
  const savedCallback=useRef(onCardStates);savedCallback.current=onCardStates;
  const initialized=useRef<string|null>(null);
  const cardRef=useRef<Record<string,CardState>>({});
  const [cardStates,setCardStates]=useState<Record<string,CardState>>({});
  const cardCommand=useCallback((id:string,action:CardAction,text='')=>{const p=latest.current,tool=p?.gameTools.find(t=>t.id===id&&t.enabled);if(!p||!tool)throw new Error('Card system unavailable.');const previous=cardRef.current[id]||freshCardState();const next=cardTransition(p,tool,previous,action,Date.now(),undefined,text);
   // Draw-first (Jessica, 2026-12-17 19:33 CST): the draw takes
   // place FIRST and the card shows only after it has produced a
   // question. A draw action that leaves the card hidden — an empty
   // pool, no unused question, no picked card — produced nothing,
   // so it commits nothing: the press is a no-op visually and the
   // overlay stays on / reverts to the animated background, never
   // a blank card. A hide/clear/new-game is not a draw and is never
   // guarded — clearing is meant to leave nothing showing.
   const isDraw=action==='draw'||action==='show'||action==='manual'||(action==='toggle'&&(previous.cleared||!previous.question));
   if(isDraw&&!drawProducedContent(p,tool,next))throw new Error('No question could be drawn. Add questions to this card system first.');
   const stored=scrubCardState(p,tool,next);
   cardRef.current={...cardRef.current,[id]:stored};setCardStates(cardRef.current);savedCallback.current?.(cardRef.current);
   // A hide ends the round (Jessica, 2026-12-21): when the last
   // card leaves the overlay, the question timer stops with it and
   // goes back to its chosen value — otherwise the timer keeps
   // counting underneath while hidden, and the next Start press
   // only pauses a stale countdown instead of starting fresh.
   // Only the question-target timer stops here: a clip card timing
   // in its own spot is untouched by a question card hiding.
   if(['question-card','blank-card','random-picker'].includes(tool.type)&&cardPhase(p,tool,previous)!=='hidden'&&cardPhase(p,tool,stored)==='hidden'&&!isAnyCardShowing(p,cardRef.current)){let stopped=false;for(const t of p.gameTools){if(t.enabled&&t.type==='countdown'){const prev=timerStates.current[t.id];if(prev&&(prev.visible||prev.running)&&(prev.target??'question')!=='clip'){const seconds=(prev.seconds??Number(t.config.seconds))||30;timerStates.current[t.id]={visible:false,running:false,remaining:seconds,seconds,at:Date.now(),target:prev.target??'question'};stopped=true;}}}if(stopped)setTimerVersion(v=>v+1);}},[]);
  const bankRef=useRef<Record<string,BankState>>({});
  const [bankStates,setBankStates]=useState<Record<string,BankState>>({});
  const bankCommand=useCallback((id:string,action:BankAction,pressValue?:number)=>{const p=latest.current,tool=p?.gameTools.find(t=>t.id===id&&t.type==='bank'&&t.enabled);if(!p||!tool)throw new Error('Bank unavailable.');const next=bankTransition(bankRef.current[id]||freshBankState(tool.config),action,Date.now(),{pressValue,roundSeconds:tool.config.roundSeconds});bankRef.current={...bankRef.current,[id]:next};setBankStates(bankRef.current);},[]);
  const deckRef=useRef<Record<string,DjState>>({});
  const [deckStates,setDeckStates]=useState<Record<string,DjState>>({});
  const deckCommand=useCallback((id:string,action:DjAction,arg?:string)=>{const p=latest.current,tool=p?.gameTools.find(t=>t.id===id&&t.type==='dj-deck'&&t.enabled);if(!p||!tool)throw new Error('DJ Deck unavailable.');const next=djTransition(deckRef.current[id]||freshDjState(),action,Date.now(),deckTrackKeys(p,tool),tool.config,arg);deckRef.current={...deckRef.current,[id]:next};setDeckStates(deckRef.current);},[]);
  const soundRef=useRef<Record<string,SoundBoardState>>({});
  const [soundStates,setSoundStates]=useState<Record<string,SoundBoardState>>({});
  const soundCommand=useCallback((id:string,action:SoundBoardAction,arg?:string)=>{const p=latest.current,tool=p?.gameTools.find(t=>t.id===id&&t.type==='sound-board'&&t.enabled);if(!p||!tool)throw new Error('Sound Board unavailable.');const next=soundBoardTransition(soundRef.current[id]||freshSoundBoardState(),action,Date.now(),arg);soundRef.current={...soundRef.current,[id]:next};setSoundStates(soundRef.current);},[]);
  const latest = useRef(project); latest.current = project;
  useEffect(()=>{if(project&&initialized.current!==project.id){initialized.current=project.id;cardRef.current=project.cardPreviewStates||{};setCardStates(cardRef.current);}},[project?.id]);
  const sequence=useRef<AbortController|null>(null);
  // Per-press progress survives a reload, a remount or a new tab
  // (loaded once per mount from browser storage, saved after every
  // press): an in-memory-only position restarted every cycle at step
  // 1 whenever the page reloaded between presses, so the Trivia
  // button kept re-running its draw step instead of advancing to
  // reveal, then hide (2026-12-17).
  const [sequenceProgress]=useState<SequenceProgress>(()=>loadSequenceProgress());
  const [sequenceRunning,setSequenceRunning]=useState(false),[sequenceError,setSequenceError]=useState("");
  const stopSequence=useCallback(()=>{sequence.current?.abort();setSequenceRunning(false);},[]);
  const resetGame=useCallback(()=>{const p=latest.current;if(!p)return;sequence.current?.abort();setSequenceRunning(false);setSequenceError('');timers.current.forEach(clearTimeout);timers.current=[];timerStates.current={};coinPhases.current={};trivia.current={};spinCounts.current={};setRuns([]);setBackgroundKey(null);setBackgroundOnly(false);setBackgroundMuted(false);for(const c of p.controls){if(isBackgroundMuteSequence(p,c)){delete sequenceProgress[c.id];}}saveSequenceProgress(sequenceProgress);setFlash(false);const next={...cardRef.current};for(const tool of p.gameTools){if(tool.enabled&&(infoTypes.includes(tool.type)||['question-card','blank-card','random-picker'].includes(tool.type)))next[tool.id]=scrubCardState(p,tool,cardTransition(p,tool,cardRef.current[tool.id]||freshCardState(),'new-game',Date.now()));}cardRef.current=next;setCardStates(next);savedCallback.current?.(next);const banks={...bankRef.current};for(const tool of p.gameTools){if(tool.enabled&&tool.type==='bank')banks[tool.id]=bankTransition(bankRef.current[tool.id]||freshBankState(tool.config),'new-game',Date.now(),{roundSeconds:tool.config.roundSeconds,pressValue:tool.config.pressValue});}bankRef.current=banks;setBankStates(banks);const decks={...deckRef.current};for(const tool of p.gameTools){if(tool.enabled&&tool.type==='dj-deck')decks[tool.id]={...freshDjState(),visible:deckRef.current[tool.id]?.visible??false};}deckRef.current=decks;setDeckStates(decks);const sounds={...soundRef.current};for(const tool of p.gameTools){if(tool.enabled&&tool.type==='sound-board')sounds[tool.id]={...freshSoundBoardState(),visible:soundRef.current[tool.id]?.visible??false,volume:soundVolume(soundRef.current[tool.id])};}soundRef.current=sounds;setSoundStates(sounds);},[]);
  const resetTurn=useCallback(()=>{const p=latest.current;if(!p)return;
   // Reset Turn (Jessica, 2026-12-21): the host pushes this at
   // the end of each turn to bring the overlay back to the
   // beginning of a turn — backdrop and category list, clean —
   // so a stale card, timer or button position cannot break the
   // next turn. This is NOT Reset Game: the scoreboards (strikes,
   // immunity, scores), the banks, the wheel total, the soundboard
   // and the question history all stay exactly as they are.
   sequence.current?.abort();setSequenceRunning(false);setSequenceError('');timers.current.forEach(clearTimeout);timers.current=[];
   timerStates.current={};setTimerVersion(v=>v+1);setRuns([]);setBackgroundOnly(false);setFlash(false);
   // Every card button goes back to press 1: a card-driving
   // sequence keeps only its saved step, so dropping it resyncs
   // the button. Wheel and mute sequences keep their positions
   // (both resync from the overlay on their next press).
   for(const c of p.controls){if(sequenceDrivesCard(p,c))delete sequenceProgress[c.id];}
   saveSequenceProgress(sequenceProgress);
   const next={...cardRef.current};
   for(const tool of p.gameTools){if(tool.enabled&&['question-card','blank-card','random-picker'].includes(tool.type))next[tool.id]=scrubCardState(p,tool,cardTransition(p,tool,cardRef.current[tool.id]||freshCardState(),'clear',Date.now()));}
   cardRef.current=next;setCardStates(next);savedCallback.current?.(next);},[]);
  // The clip-card timer never starts on its own (Jessica, 2026-12-21):
  // showing a clip card must leave the timer sitting still at its full
  // chosen value until the host presses Start — never counting down
  // from a stale running flag left over from an earlier run. The
  // question timer got this discipline in PR #343 (a card hiding stops
  // it and returns it to its chosen value); the clip timer was exempt
  // there, so a run that reached zero stayed running in state and the
  // next clip card played its timer on sight. Resetting here — when
  // the clip card is prepared, displayed or hidden — stops the
  // clip-target timer and returns it to its chosen value. A question
  // timer is untouched: only a timer whose target is Clip resets.
  const resetClipTimer=useCallback(()=>{const p=latest.current;if(!p)return;const tool=singleTimerTool(p);if(!tool)return;const prev=timerStates.current[tool.id];if(!prev||(prev.target??'question')!=='clip')return;const seconds=(prev.seconds??Number(tool.config.seconds))||30;timerStates.current[tool.id]={visible:false,running:false,remaining:seconds,seconds,at:Date.now(),target:'clip'};setTimerVersion(v=>v+1);},[]);
  useEffect(()=>()=>sequence.current?.abort(),[]);
  const serial = useRef(0); const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const trivia = useRef<Record<string, number>>({});
  // Total spins, per wheel, for this session: the count the wheel
  // shows ("Total spins: N"). It is cumulative — the fired-tool run
  // for a wheel REPLACES the previous run for the same tool, so
  // counting the runs on screen always reads 1 (the re-test bug,
  // 2026-12-17: "Total spins" stuck at 1 after two spins). Each spin
  // stamps its number onto its run (spinNumber), and a new game
  // (resetGame) restarts the count.
  const spinCounts = useRef<Record<string, number>>({});
  const timerStates=useRef<Record<string,TimerState>>({});
  const coinPhases=useRef<Record<string,CoinPhase>>({});
  const [runs, setRuns] = useState<Run[]>([]);
  // A ref mirror of the runs, so fire() can tell whether a wheel is
  // already showing on the overlay (the press-2 spin gate for the
  // wheel draw) without the callback going stale between presses.
  const runsRef = useRef<Run[]>([]); runsRef.current = runs;
  // Bumps on every timer action, so the timer video (derived from
  // the timer state below) re-points the moment the host flips the
  // Question/Clip toggle — even while the timer is hidden and no
  // run changes.
  const [timerVersion, setTimerVersion] = useState(0);
  const [backgroundKey, setBackgroundKey] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  // Background only (Jessica, 2026-12-17): when true, the overlay
  // shows ONLY the looping background video — every other overlay
  // element (scoreboard, timer, question card/frame, YouTube frame,
  // wheel, dice, layers, compositions) is hidden, not removed. The
  // flag only suppresses rendering; no visibility state is cleared,
  // so turning it off brings back exactly what was showing. It is a
  // hide-only view, never a clear-all: nothing is deleted.
  const [backgroundOnly, setBackgroundOnly] = useState(false);
  // Mute background (Jessica, 2026-12-20 18:58 CST): when true, the
  // looping background video's sound is muted on the overlay — the
  // video keeps playing visually, only its sound is off. It mutes
  // ONLY the background video loop: the Yippee clip, opener clip,
  // timer videos, soundboard and YouTube clip card are untouched
  // (they render through their own players, never the background
  // OverlayAsset). The flag only flips the background video's
  // muted property, so unmuting restores the sound at once.
  const [backgroundMuted, setBackgroundMuted] = useState(false);
  const backgroundMutedRef = useRef(false); backgroundMutedRef.current = backgroundMuted;
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const remove = useCallback((id: number) => setRuns(items => items.filter(item => item.id !== id)), []);
  const fire = useCallback(function fire(control: ProjectEvent,outcomes?:Record<string,{result:string;segments?:string[];phase?:CoinPhase;timer?:TimerState;bank?:BankState;audio?:DjState|SoundBoardState}>) {
    const p = latest.current; if (!p) return;
    if(control.action==='sequence'){
      const error=controlConnectionError(p,control);if(error)throw new Error(error);
      if(sequence.current&&!sequence.current.signal.aborted)return;
      const controller=new AbortController();sequence.current=controller;setSequenceRunning(true);setSequenceError('');
      // The Wheel cycle resyncs from the overlay (Jessica,
      // 2026-12-20): the per-press position is saved in the browser
      // and survives a reload, a remount and a Reset — but the wheel
      // run does not, and resetGame does not clear the saved
      // position. After a reload or a Reset the overlay is empty
      // while the saved position can still point at the hide step,
      // so the next press runs hide (a silent no-op) and the whole
      // cycle shifts one press late — the live re-check saw press 1
      // show nothing, press 2 show paused, press 3 spin. When no
      // wheel run is showing, drop the saved position so this press
      // starts at step 1 (show, paused). When the wheel IS showing,
      // the saved position is kept — the next press is the spin,
      // then the hide.
      if (p.id === YIPPEE_KI_YAY_PROJECT_ID) {
        const wheel = p.gameTools.find(t => t.type === 'wheel' && t.enabled);
        if (wheel && (control.toolIds || []).length === 1 && control.toolIds![0] === wheel.id
          && !runsRef.current.some(r => r.tool?.id === wheel.id)) {
          delete sequenceProgress[control.id];
        }
      }
      // The Mute background cycle resyncs from the overlay (the
      // same one-press-late failure PR #335 fixed for the wheel):
      // the per-press position is saved in the browser and survives
      // a reload, a remount and a Reset — but the muted flag does
      // not. After a reload the overlay is unmuted while the saved
      // position can still point at the unmute step, so the next
      // press runs unmute (a silent no-op) and the button looks
      // dead. When the background is NOT muted, drop the saved
      // position so this press starts at step 1 (mute). When it IS
      // muted, the saved position is kept — the next press is the
      // unmute.
      if (isBackgroundMuteSequence(p, control) && !backgroundMutedRef.current) {
        delete sequenceProgress[control.id];
      }
      // The press reports its own outcome (Jessica, 2026-12-20): the
      // caller learns whether the sequence ran or failed, instead of
      // the dashboard claiming "action triggered" the moment fire()
      // returns. The promise never rejects — a failure resolves to
      // its message, so callers that ignore the return (the practice
      // page) see nothing change.
      const settled = runSequence(p,control,async target=>{fire(target);},controller.signal,sequenceProgress).then(
        () => ({ ok: true as const }),
        (e) => { const message = e instanceof Error ? e.message : 'Sequence stopped.'; setSequenceError(message); return { ok: false as const, message }; },
      );
      void settled.finally(()=>{saveSequenceProgress(sequenceProgress);if(sequence.current===controller){sequence.current=null;setSequenceRunning(false);}});return settled;
    }
    if(p.gameTools.some(t=>t.type==='youtube'&&t.enabled&&control.action===`tool.${t.id}`)){dashboardCallback.current?.(control);return;}
    // The Clip Card's two step actions (Jessica, 2026-12-20): display
    // (and play) and hide the staged clip card. They are dashboard
    // commands, not runtime runs — the dashboard callback
    // translates them into the YouTube display/hide command for the
    // live card state.
    // On the overlay there is no callback, so a step fired there is a
    // safe no-op instead of a wrong video: nothing on the overlay ever
    // plays the drop video for a Clip Card press.
    if (control.action.startsWith('youtube.clip.')) { dashboardCallback.current?.(control); return; }
    // Next Puzzle (Jessica, 2026-12-13): the board advances to the
    // next puzzle from its pool — a new category and a new phrase.
    // This changes the saved board, so the page handles it through
    // the dashboard callback (like YouTube), not as a temporary run.
    if(control.action.startsWith("board.next.")){dashboardCallback.current?.(control);return;}
    if(control.action.startsWith("result.hide.")){
      const target=control.action.slice(12);
      setRuns(items=>items.map(item=>item.control.id===target?{...item,exitingAt:Date.now()}:item));
      const shown=p.controls.find(c=>c.id===target),seconds=shown?.overlayResult?.exitSeconds||0;
      const timer=setTimeout(()=>{timers.current=timers.current.filter(t=>t!==timer);setRuns(items=>items.filter(item=>item.control.id!==target||!item.exitingAt));},Math.max(0,Math.min(5,seconds))*1000);timers.current.push(timer);return;
    }
    // Background only (Jessica, 2026-12-17): hide everything on the
    // overlay except the looping background video, or bring back what
    // was showing. These only flip the render flag — no visibility
    // state is cleared, so restore shows exactly what was showing.
    if(control.action==='overlay.background-only'){setBackgroundOnly(true);return;}
    if(control.action==='overlay.background-only.restore'){setBackgroundOnly(false);return;}
    // Mute background (Jessica, 2026-12-20 18:58 CST): mute or
    // unmute the looping background video's sound on the overlay.
    // These only flip the muted flag on the background video — the
    // video keeps looping visually, and nothing else is muted.
    if(control.action==='overlay.background-mute'){setBackgroundMuted(true);return;}
    if(control.action==='overlay.background-unmute'){setBackgroundMuted(false);return;}
    const connectionError=controlConnectionError(p,control);if(connectionError)throw new Error(connectionError);
    const legacyPicker=p.gameTools.find(t=>t.type==='random-picker'&&control.action===`tool.${t.id}`);if(legacyPicker){cardCommand(legacyPicker.id,'draw');return;}
    const card=cardControl(control.action);if(card){cardCommand(card.toolId,card.action,String(p.gameTools.find(t=>t.id===card.toolId)?.config.text||""));return;}
    const bankToggleId=/^bank\.toggle\.(.+)$/.exec(control.action||'')?.[1];if(bankToggleId){const tool=p.gameTools.find(t=>t.id===bankToggleId&&t.type==='bank'&&t.enabled);if(!tool)return;const next=outcomes?.[tool.id]?.bank||bankTransition(bankRef.current[tool.id]||freshBankState(tool.config),'toggle',Date.now());bankRef.current={...bankRef.current,[tool.id]:next};setBankStates(bankRef.current);return;}
    const audioToggleId=/^audio\.toggle\.(.+)$/.exec(control.action||'')?.[1];if(audioToggleId){const tool=p.gameTools.find(t=>t.id===audioToggleId&&(t.type==='dj-deck'||t.type==='sound-board')&&t.enabled);if(!tool)return;const outcome=outcomes?.[tool.id]?.audio;if(tool.type==='dj-deck'){const next=(outcome as DjState|undefined)||djTransition(deckRef.current[tool.id]||freshDjState(),'toggle',Date.now(),deckTrackKeys(p,tool),tool.config);deckRef.current={...deckRef.current,[tool.id]:next};setDeckStates(deckRef.current);}else{const next=(outcome as SoundBoardState|undefined)||soundBoardTransition(soundRef.current[tool.id]||freshSoundBoardState(),'toggle',Date.now());soundRef.current={...soundRef.current,[tool.id]:next};setSoundStates(soundRef.current);}return;}
    const later = (fn: () => void, ms: number) => { const timer = setTimeout(() => { timers.current = timers.current.filter(x => x !== timer); fn(); }, ms); timers.current.push(timer); };
    const add = (entry: Omit<Run, "id" | "at" | "control">, seconds: number) => {
      const id = ++serial.current;
      setRuns(items => [...items.filter(item => entry.tool ? item.tool?.id !== entry.tool.id : entry.asset ? (item.asset?.storageKey || item.asset?.name) !== (entry.asset.storageKey || entry.asset.name) : true), { ...entry, id, at: Date.now(), control }]);
      if(Number.isFinite(seconds))later(() => remove(id), Math.max(1, seconds) * 1000);
    };
    const timer=timerAction(control.action);
    if(timer){const tool=p.gameTools.find(t=>t.id===timer.toolId&&t.type==='countdown'&&t.enabled);if(!tool)return;
      // A chosen value (timer.set) is the duration for this
      // transition; every other operation uses the saved duration
      // — the transition itself keeps a chosen value on the state,
      // so a later start, pause/resume, or restart after zero
      // uses it (lib/timer-controls).
      const seconds=timer.operation==='set'&&timer.seconds!=null?timer.seconds:Number(tool.config.seconds)||10;
      // The live server's timer row carries the target and the
      // chosen seconds in its outcome; a local transition keeps
      // them on the state. Either way the video reads them from
      // here, so a toggle flip re-points it at once.
      const outcomeTimer=outcomes?.[tool.id]?.timer;
      const state=outcomeTimer?{...outcomeTimer,target:outcomeTimer.target??'question',seconds:(outcomeTimer.seconds??Number(tool.config.seconds))||30}:timerTransition(timerStates.current[tool.id],timer.operation,seconds,Date.now(),timer.operation==='target'?timer.target:undefined);timerStates.current[tool.id]=state;setTimerVersion(v=>v+1);
      // A chosen value also becomes the timer's saved value, so
      // it survives a reload and the next publish: the dashboard
      // callback persists it into the tool config (the builder
      // page handles timer.set there; the overlay has no callback
      // and the live server keeps the value in its timer row).
      if(timer.operation==='set'&&!outcomes?.[tool.id]?.timer)dashboardCallback.current?.(control);
      if(!state.visible){setRuns(items=>items.filter(item=>item.tool?.id!==tool.id));return;}
      const existingControl=p.controls.find(c=>c.action===`timer.show.${tool.id}`)||p.controls.find(c=>c.action===`timer.toggle.${tool.id}`)||control;
      const id=++serial.current;setRuns(items=>[...items.filter(item=>item.tool?.id!==tool.id),{id,at:state.at,control:existingControl,tool,timerState:state}]);return;
    }
    if(control.action.startsWith('coin.cycle.')){
      const id=control.action.slice(11),tool=p.gameTools.find(tool=>tool.id===id&&tool.type==='coin-toss'&&tool.enabled);if(!tool)return;
      const phase=outcomes?.[id]?.phase||nextCoinPhase(coinPhases.current[id]);coinPhases.current[id]=phase;
      if(phase==='hide'){setRuns(items=>items.filter(item=>item.tool?.id!==id));return;}
      const result=phase==='flip'?(outcomes?.[id]?.result||coinOutcome(crypto.getRandomValues(new Uint32Array(1))[0])):'';
      add({tool,result,coinPhase:phase},Infinity);return;
    }
    if(control.action.startsWith('asset.show.')){const asset=p.assets.find(a=>(a.storageKey||a.name)===control.action.slice(11));if(asset)add({asset},Infinity);return;}
    const playTool = (id: string) => {
      const storedTool = latest.current?.gameTools.find(t => t.id === id && t.enabled && t.inToolbox);
      if (!storedTool || storedTool.type==='youtube') return;
      const chosen=outcomes?.[id];
      const tool=chosen?.segments?{...storedTool,config:{...storedTool.config,segments:chosen.segments}}:storedTool;
      if(tool.type==='random-picker'){cardCommand(id,'draw');return;}
      const config = tool.config;
      const choices = (Array.isArray(config.segments) ? config.segments : Array.isArray(config.items) ? config.items : ["Winner"]).map(String);
      let result = "";
      let spinNumber: number | undefined;
      let wheelPaused: boolean | undefined;
      if (tool.type === "wheel") { if(!choices.length)throw new Error("Add choices to "+tool.name+" in Workshop."); result = choices[crypto.getRandomValues(new Uint32Array(1))[0] % choices.length];
        // The Wheel cycle (Jessica, 2026-12-20 06:52 CST): press 1
        // SHOWS the wheel paused on the overlay, press 2 SPINS it,
        // press 3 hides it. A spin is a press while the wheel is
        // already on the overlay, so the gate is the wheel run
        // already showing — the same gate as the draw below. A show
        // is not a spin: the spin count stays where it is (the
        // paused run carries the current count, 0 before any spin),
        // and only a real spin increments it, so "Total spins" stays
        // honest. Other projects keep the old behavior — a fire
        // spins at once.
        const wheelAlreadyShowing = p.id === YIPPEE_KI_YAY_PROJECT_ID && runsRef.current.some(r => r.tool?.id === tool.id);
        if (p.id === YIPPEE_KI_YAY_PROJECT_ID && !wheelAlreadyShowing) { spinNumber = spinCounts.current[tool.id] || 0; wheelPaused = true; }
        else { spinCounts.current[tool.id] = (spinCounts.current[tool.id] || 0) + 1; spinNumber = spinCounts.current[tool.id]; wheelPaused = p.id === YIPPEE_KI_YAY_PROJECT_ID ? false : undefined; }
        // Wheel draw (Yippee Ki Yay, Jessica 2026-12-20): the draw
        // happens on the SPIN — press 2 — not on the show. Press 1
        // shows the wheel with a random segment; drawing then would
        // consume a pool item for a category the wheel never landed
        // on. The gate is the shared wheelAlreadyShowing above.
        // The draw lands on the card back there; the dashboard
        // status box tells the host what was drawn (the category,
        // and for a clip category the drawn title) through the
        // onWheelDrawn callback.
        if (wheelAlreadyShowing) {
          const target = yippeeWheelDrawTarget(p, result);
          if (target) {
            try {
              cardCommand(target.tool.id, target.action);
              const drawn = cardRef.current[target.tool.id]?.question?.question;
              wheelDrawnCallback.current?.(target.clip && drawn ? `Wheel → ${target.category} → ${drawn}` : `Wheel → ${target.category}`);
            } catch (e) {
              wheelDrawnCallback.current?.(`Wheel → ${target.category} — ${e instanceof Error ? e.message : 'No draw was made.'}`);
            }
          }
        }
      }
      if (tool.type === "coin-toss") result = chosen?.result || coinOutcome(crypto.getRandomValues(new Uint32Array(1))[0]);
      if (tool.type === "dice") result = String(1 + Math.floor(Math.random() * Math.min(100,Math.max(2, Math.floor(Number(config.sides) || 6)))));
      if (tool.type === "trivia-list") {
        const questions = Array.isArray(config.questions) ? config.questions : [];
        // Draw-first: an empty pool draws nothing, so the press
        // shows nothing — no "No questions saved" panel standing
        // on the overlay, just the animated background.
        if(!questions.length)throw new Error("Add questions to "+tool.name+" in Workshop.");
        const turn = trivia.current[id] || 0; trivia.current[id] = turn + 1;
        const question = questions[Math.floor(turn / 2) % Math.max(1, questions.length)];
        add({ tool, question, reveal: turn % 2 === 1 }, 60); return;
      }
      if(chosen)result=chosen.result;
      // A wheel is a 3-press cycle with an explicit hide (press 3 /
      // result.hide): it persists on the overlay until the host hides
      // it (Jessica, 2026-12-17). It must NOT auto-expire after 12
      // seconds — the host talks through the landed category, and a
      // wheel that vanishes mid-sentence (or before press 2) is the
      // flash-then-black the staging test caught. So a wheel run has
      // no timer; only an explicit hide, a Reset, or a re-spin
      // (which replaces it) removes it.
      add({ tool, result, spinNumber, wheelPaused }, tool.config.triggerOnly ? Infinity : tool.type === "countdown" ? Math.max(1, Number(config.seconds) || 10) + 3 : tool.type === "poll" ? 3600 : tool.type === "city-crime-scene" ? Infinity : tool.type === "wheel" ? Infinity : 12);
    };
    if (control.action.startsWith("background.show.")) { setBackgroundKey(control.action.slice("background.show.".length)); return; }
    if (control.action.startsWith("alert.") && p.overlay.showAlerts) add({ message: control.label }, 5);
    if (control.action === "wheel.spin" && p.wheel?.enabled) {
      const legacy: GameTool = { id: "legacy-wheel", type: "wheel", name: p.wheel.title, enabled: true, config: { title: p.wheel.title, segments: p.wheel.segments, wheelStyle: "hazard" } };
      const segment = p.wheel.segments[crypto.getRandomValues(new Uint32Array(1))[0] % p.wheel.segments.length];
      spinCounts.current['legacy-wheel']=(spinCounts.current['legacy-wheel']||0)+1;
      add({ tool: legacy, result: segment, spinNumber: spinCounts.current['legacy-wheel'] }, 12);
      // Wheel draw (Yippee Ki Yay, Jessica 2026-12-20): landing on
      // a category draws from that category's pool behind the
      // scenes — the draw lands on the card back there, the button
      // only calls it. The dashboard status box tells the host what
      // was drawn (the category, and for a clip category the drawn
      // title) through the onWheelDrawn callback; the draw itself
      // stays staged and cleared, so nothing reaches the overlay.
      // A dashboard with no callback (the published overlay) draws
      // nothing visible either — the staged state is server-won
      // there, and the published dashboard's own wheel draw is
      // server-side work still owed. A pool with nothing left
      // reports the category and why, instead of failing the spin.
      if (p.id === YIPPEE_KI_YAY_PROJECT_ID) {
        const target = yippeeWheelDrawTarget(p, segment);
        if (target) {
          try {
            cardCommand(target.tool.id, target.action);
            const drawn = cardRef.current[target.tool.id]?.question?.question;
            wheelDrawnCallback.current?.(target.clip && drawn ? `Wheel → ${target.category} → ${drawn}` : `Wheel → ${target.category}`);
          } catch (e) {
            wheelDrawnCallback.current?.(`Wheel → ${target.category} — ${e instanceof Error ? e.message : 'No draw was made.'}`);
          }
        }
      }
    }
    (control.toolIds || []).forEach(playTool);
    if (control.compositionId && p.compositions?.some(c => c.id === control.compositionId && c.inProject)) {
      add({ compositionId: control.compositionId }, p.compositions.find(c => c.id === control.compositionId)!.duration + 1);
    }
    let elapsed = 0;
    for (const step of control.buttonMode === "chain" ? control.chain || [] : []) {
      elapsed += step.timing.mode === "delay" ? Math.max(0, Number(step.timing.seconds) || 0) * 1000 : 0;
      const execute = () => {
        const current = latest.current; if (!current) return;
        if (step.kind === "tool") playTool(step.refId);
        if (step.kind === "asset") {
          const asset = current.assets.find(a => a.inProject && (a.storageKey === step.refId || a.name === step.refId));
          if (asset) add({ asset }, Math.max(8, Number(asset.edits?.trimEnd) || 60));
        }
        if (step.kind === "composition") {
          const composition = current.compositions?.find(c => c.id === step.refId && c.inProject);
          if (composition) add({ compositionId: composition.id }, composition.duration + 1);
        }
        if (step.kind === "animation") { setFlash(true); later(() => setFlash(false), 700); }
      };
      if (elapsed) later(execute, elapsed); else execute();
    }
    if (!control.toolIds?.length && !control.compositionId && !control.chain?.length) { setFlash(true); later(() => setFlash(false), 700); }
  }, [remove,cardCommand]);
  // The timer video (Jessica, 2026-12-20): Yippee Ki Yay only — the
  // video for the host's chosen value and spot, read by the frame
  // (FrameTimer, dynamite spot) and the clip card (the page passes
  // it to YouTubeOverlayPlayer). Derived from the timer's live state
  // — timerVersion bumps on every timer action, so a toggle flip
  // re-points the video at once — falling back to the tool's saved
  // value and the Question spot before any timer action. Other
  // projects get null and keep the code countdown.
  void timerVersion;
  const timerProject = latest.current;
  const timerTool = timerProject ? singleTimerTool(timerProject) : undefined;
  const timerToolState = timerTool ? timerStates.current[timerTool.id] : undefined;
  const timerVideo: RuntimeTimerVideo | null = timerProject?.id === YIPPEE_KI_YAY_PROJECT_ID && timerTool ? {
    toolId: timerTool.id,
    target: (timerToolState?.target ?? 'question') as TimerVideoTarget,
    seconds: (timerToolState?.seconds ?? Number(timerTool.config.seconds)) || 30,
    running: timerToolState?.running ?? false,
    remaining: timerToolState?.remaining ?? ((timerToolState?.seconds ?? Number(timerTool.config.seconds)) || 30),
    at: timerToolState?.at ?? 0,
    visible: timerToolState?.visible ?? false,
    src: timerVideoSrc(timerToolState?.target ?? 'question', (timerToolState?.seconds ?? Number(timerTool.config.seconds)) || 30),
  } : null;
  return { runs, backgroundKey, backgroundOnly, backgroundMuted, flash, fire, remove,cardStates,cardCommand,bankStates,bankCommand,deckStates,deckCommand,soundStates,soundCommand,sequenceRunning,sequenceError,stopSequence,resetGame,resetTurn,resetClipTimer,onTimerExpired:(toolId:string)=>timerExpiredCallback.current?.(toolId),timerVideo };
}


function PollRun({tool,controlId,slug,live}:{tool:GameTool;controlId:string;slug:string;live:boolean}) {
 const options=Array.isArray(tool.config.options)?tool.config.options.map(String):[];
 const [counts,setCounts]=useState<number[]>(options.map(()=>0));
 const [voted,setVoted]=useState<number|null>(null);
 const [eventId,setEventId]=useState<number|null>(null);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const endpoint=`/api/live/${encodeURIComponent(slug)}/poll/${encodeURIComponent(tool.id)}?control=${encodeURIComponent(controlId)}`;
 const apply=useCallback((data:{eventId:number;counts:{option:number;votes:number}[];voted:number|null})=>{
   setCounts(options.map((_,i)=>data.counts.find(row=>row.option===i)?.votes || 0));setVoted(data.voted);setEventId(data.eventId);setError("");
 },[options.length]);
 useEffect(()=>{
   if(!live)return;
   let cancelled=false;let timer:ReturnType<typeof setTimeout>;
   const refresh=async()=>{try{const response=await fetch(endpoint,{cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error || "Unable to load votes.");if(!cancelled)apply(data);}catch(e){if(!cancelled)setError(e instanceof Error?e.message:"Unable to load votes.");}finally{if(!cancelled)timer=setTimeout(refresh,1000);}};
   void refresh();return()=>{cancelled=true;clearTimeout(timer);};
 },[live,endpoint,apply]);
 async function vote(option:number) {
   if(voted!==null || busy)return;
   if(!live){setCounts(values=>values.map((n,i)=>i===option?n+1:n));setVoted(option);return;}
   setBusy(true);
   try{const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({option,eventId})});const data=await response.json();if(!response.ok)throw new Error(data.error || "Vote failed.");apply(data);}catch(e){setError(e instanceof Error?e.message:"Vote failed.");}finally{setBusy(false);}
 }
 return <><strong>{String(tool.config.question || tool.name)}</strong><div>{options.map((option,i)=><button key={i} disabled={busy || voted!==null || (live && eventId===null)} onClick={()=>void vote(i)} style={{display:"block",width:"100%",marginTop:8,padding:8,color:"inherit",background:"transparent",border:"1px solid currentColor"}}>{option} · {counts[i]} votes{voted===i?" ✓":""}</button>)}</div>{voted!==null && <p role="status">Vote recorded</p>}{error && <p role="alert">{error}</p>}</>;
}

// The Wheel is pinned to the centre of the overlay (Jessica,
// 2026-12-22): it used to land in a different vertical slot every
// time it was fired, because its top came from the index cascade
// (12 + index * (76 / count)%) — the slot moved with however many
// other runs were showing and the order they fired in, even when
// nothing else was visible (an invisible timer run still counts
// toward the list). The pin is a wheel-only override, spread last
// so it wins over the cascade, any saved placement and any dragged
// position: left/top 50% with the standalone `translate` property
// centring the box on its own centre. `translate` (not `transform`)
// is load-bearing here: the entrance/exit animations in motionStyle
// animate `transform` (slide/zoom), and a `transform` centre would
// be overwritten by the animation's final keyframe — `translate`
// composes with it, so the wheel still slides/zooms in and out
// normally and always settles dead centre. Position only: the pin
// never sets width or height, so the wheel's size is untouched.
const WHEEL_PIN: import("react").CSSProperties = { left: "50%", top: "50%", translate: "-50% -50%" };

function ToolRun({ run, assets, index, count, live, slug, ccssEntitled, onTimerExpired, frameVisible = true, cardShowing = true, spinCount = 0 }: { run: Run; assets: ProjectAsset[]; index: number; count: number; live: boolean; slug: string; ccssEntitled?: boolean; onTimerExpired?: (toolId: string) => void; frameVisible?: boolean; cardShowing?: boolean; spinCount?: number }) {
  const tool = run.tool!; const [now, setNow] = useState(run.at);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 100); return () => clearInterval(timer); }, []);
  const config = tool.config; const remaining = run.timerState ? Math.max(0,Math.ceil(run.timerState.remaining-(run.timerState.running?Math.max(0,now-run.timerState.at)/1000:0))) : Math.max(0, Math.ceil((Number(config.seconds) || 10) - (now - run.at) / 1000));
  // Timer expiry, detected on read (the Bank's settleBankState pattern,
  // lib/bank.ts): the 100ms clock above is the read, and the moment a
  // running countdown's remaining reaches zero the expiry is surfaced
  // once per run — the steal timer will trigger from this hook (Yippee
  // Ki Yay fix pass, 2026-12-17). A shown-but-not-started timer
  // (timer.show) never fires: it is not running and its remaining is
  // the full total. Preview runs (id 0) never fire either.
  // The expiry is also gated on the frame being visible (Jessica,
  // 2026-12-17): a shown-but-gated timer counts down invisibly while
  // the frame is down, and must not fire the steal trigger at zero
  // with nothing on screen.
  const expiredRun = useRef(0);
  const timerRunning = run.timerState ? run.timerState.running : true;
  const onTimerExpiredRef = useRef(onTimerExpired); onTimerExpiredRef.current = onTimerExpired;
  useEffect(() => {
    if (!frameVisible || !cardShowing || tool.type !== "countdown" || run.id === 0 || !timerRunning || remaining > 0) return;
    if (expiredRun.current === run.id) return;
    expiredRun.current = run.id;
    onTimerExpiredRef.current?.(tool.id);
  }, [frameVisible, cardShowing, tool.type, tool.id, run.id, timerRunning, remaining]);
  // A control stamped with the bare default never sat anywhere on
  // purpose — it is the "never positioned" marker. Ignore it here so
  // the tool's own saved placement (a template's designed spot) wins,
  // and a tool with no placement falls back to the index cascade in
  // the style below instead of stacking on the same default spot.
  // A control whose result differs from the default IS a deliberate
  // position (a drag, a named size) and keeps winning.
  const placement=run.control.overlayResult && !isDefaultOverlayResult(run.control.overlayResult) ? run.control.overlayResult : undefined;
  // The countdown timer is glued to the question-card frame's
  //  dynamite box (Jessica, 2026-12-17/18): it is a permanent
  //  fixture of the frame, not a fired run — so a fired countdown
  //  run renders nothing here. The timer itself is rendered once,
  //  by FrameTimer below, whenever the frame is up: it never leaves
  //  the dynamite box, never moves, never resizes, and no saved
  //  placement or control position can shift it. A preview run
  //  (id 0, the staging appearance preview) still renders the
  //  timer at its glued spot, so the host sees it while editing.
  //  The expiry hook above still runs for a real countdown run:
  //  the steal trigger fires when a running timer reaches zero
  //  with a question on the frame, exactly as before.
  if(tool.type==='countdown'){
   if(run.id!==0)return null;
   return <StyledTimer tool={{...tool,config:{...tool.config,placement:DYNAMITE_BOX,appearance:{...(tool.config.appearance as Record<string,unknown>||{}),transparentBackground:false}}}} remaining={Number(config.seconds)||10} total={Number(config.seconds)||10}/>;
  }  const revealResult = now - run.at >= 1800;
  // A fired Plinko shows THE BOARD ITSELF (Jessica, 2026-11-15): no
  // panel slab around it — no panel background, border or padding, no
  // ToolArtwork strip, no <h3> heading (the only title is the one
  // drawn inside the board graphic) — and the section can never
  // scroll: the board scales to fit its box instead (PlinkoDisplay
  // fill). The same bare treatment now covers the other shown tools
  // (Yippee Ki Yay fix pass, 2026-12-17): a fired wheel, dice, coin,
  // random-picker result or trivia-list question renders its display
  // directly, sized to its content — an absolutely positioned box
  // with no width shrink-wraps to what it holds — instead of an
  // oversized mostly-empty dark panel. A saved placement still wins
  // (the placement spreads below override the shrink-wrap), and the
  // blank board (null above) and scoreboard (QuestionCards) are
  // untouched.
  const isPlinko = tool.type === "plinko";
  const bareDisplay = isPlinko || tool.type === "trivia-list" || tool.type === "random-picker" || tool.type === "wheel" || tool.type === "dice" || tool.type === "coin-toss";
  // A letter board is a stage piece, not a panel (Jessica, 2026-12-13):
  // the generic run panel is an opaque dark slab at the board's own
  // spot, so it sat on top of the board's tile grid and hid it — the
  // live board showed only the panel and its heading, never a tile.
  // The board is already drawn by the board section below whenever it
  // is placed, so a fired board adds nothing here.
  if(tool.type==='blank-board')return null;
  return <section aria-label={tool.name} style={{ boxSizing:"border-box", position:"absolute", left:"20%", top:`${12 + index * (76 / Math.max(1,count))}%`, width:"60%", padding:"1rem", zIndex:30, ...toolStyle(tool), ...(bareDisplay?{backgroundColor:"transparent",border:"none",padding:0,width:"auto",height:"auto",maxWidth:"60%"}:{}), maxHeight:bareDisplay?"none":`${76 / Math.max(1,count) - 3}%`, overflow:bareDisplay?(isPlinko?"hidden":"visible"):"auto", ...overlayToolPlacement(tool), ...(placement?{left:placement.x+"%",top:placement.y+"%",width:placement.width+"%",height:placement.height+"%",maxHeight:"none",zIndex:placement.layer}: {}), ...motionStyle(run), ...(tool.type === "wheel" ? WHEEL_PIN : {}) }}>
    {!bareDisplay && <ToolArtwork tool={tool} assets={assets}/>}{!bareDisplay && toolShowsTitle(tool) && <h3>{toolTitle(tool)}</h3>}
    {tool.type === "wheel" && <WheelDisplay colors={wheelColors(config as Record<string,unknown>)} textColor={String((config.appearance as Record<string,unknown>)?.textColor||"#14213a")} entries={(Array.isArray(config.segments)?config.segments:[]).map(String)} result={run.result||""} elapsed={now-run.at} preview={run.id===0} paused={run.wheelPaused ?? false} artSrc={chanceArtUrl(tool,assets)} faceSrc={wheelFaceArtUrl(tool,assets)} spinCount={spinCount} variant={wheelVariant(config as Record<string,unknown>)}/>}
    {tool.type === "random-picker" && <><div>{(Array.isArray(config.segments) ? config.segments : Array.isArray(config.items) ? config.items : []).map(String).join(" · ")}</div><strong role="status">{revealResult ? run.result : "Choosing…"}</strong></>}
    {tool.type === "coin-toss" && <CoinDisplay result={run.result} elapsed={now-run.at} preview={run.id===0} ready={run.coinPhase==='show'} faceColor={String(config.faceColor||"#ffd166")} textColor={String((config.appearance as Record<string,unknown>)?.textColor||"#382608")}/>}
    {tool.type === "dice" && <DiceDisplay faceColor={String(config.faceColor||"#f5faff")} pipColor={String(config.pipColor||"#102132")} result={Number(run.result)||1} sides={Math.min(100,Math.max(2,Math.floor(Number(config.sides)||6)))} elapsed={now-run.at} preview={run.id===0} artSrc={chanceArtUrl(tool,assets)}/>}
    {tool.type === "plinko" && (()=>{let o:any={};try{o=JSON.parse(String(run.result||"{}"));}catch{}const slots=Array.isArray(o.slots)?o.slots.map(String):(Array.isArray(config.slots)?config.slots.map(String):[]);return <PlinkoDisplay fill title={String(config.title||tool.name)} slots={slots} winner={Number(o.winner)||0} rows={Math.min(14,Math.max(4,Number(config.rows)||9))} elapsed={now-run.at} preview={run.id===0} pegColor={String(config.pegColor||"#8b9bb4")} ballColor={String(config.ballColor||"#ff5d5d")} colors={wheelColors(config as Record<string,unknown>)} textColor={String((config.appearance as Record<string,unknown>)?.textColor||"#14213a")} artSrc={plinkoBoardArtUrl(tool,assets)}/>})()}
    {tool.type === "higher-lower" && (()=>{let o:any=null;try{o=JSON.parse(String(run.result||"null"));}catch{}return <HigherLowerDisplay outcome={o||undefined} elapsed={now-run.at} preview={run.id===0} textColor={String((config.appearance as Record<string,unknown>)?.textColor||"#ffffff")} artSrc={chanceArtUrl(tool,assets)}/>})()}
    {tool.type === "cliffhanger" && (()=>{let o:any=null;try{o=JSON.parse(String(run.result||"null"));}catch{}return <CliffhangerDisplay outcome={o||undefined} elapsed={now-run.at} preview={run.id===0} textColor={String((config.appearance as Record<string,unknown>)?.textColor||"#ffffff")} artSrc={chanceArtUrl(tool,assets)}/>})()}
    {tool.type === "city-crime-scene" && ccssEntitled !== false && <CityCrimeSceneOverlay tool={tool} result={run.result} assets={assets}/>}
    {tool.type === "poll" && <PollRun tool={tool} controlId={run.control.id} slug={slug} live={live}/>}
    {tool.type === "trivia-board" && <div className="runtime-jeopardy-grid">{(Array.isArray(config.categories)?config.categories:[]).map((category:any,i:number)=><div key={i}><strong>{String(category.name)}</strong>{(Array.isArray(category.questions)?category.questions:[]).map((q:any,j:number)=><p key={j}>{q.used?'USED':String(q.value)}</p>)}</div>)}</div>}
    {tool.type === "trivia-list" && <><p>{String(run.question?.question || run.question?.prompt || "No questions saved")}</p>{run.reveal && <strong>Answer: {String(run.question?.answer || "")}</strong>}</>}
  </section>;
}

export function ControlAppearancePreview({control,project,state,states}:{control:ProjectEvent;project:Project;state?:CardState;states?:Record<string,CardState>}) {
 const tool=project.gameTools.find(t=>control.toolIds?.includes(t.id)&&t.type!=="youtube");
 const asset=control.action.startsWith('asset.show.')?project.assets.find(a=>(a.storageKey||a.name)===control.action.slice(11)):undefined;
 if(asset){const r=control.overlayResult||defaultOverlayResult;return <div aria-label="Appearance preview only" style={{position:'absolute',left:r.x+'%',top:r.y+'%',width:r.width+'%',height:r.height+'%',pointerEvents:'none'}}>{mediaKind(asset)==='video'?<video src={asset.url} muted style={{width:'100%',height:'100%',objectFit:'contain'}}/>:mediaKind(asset)==='audio'?<p>{asset.name} · audio</p>:<img src={asset.url} alt={asset.name} style={{width:'100%',height:'100%',objectFit:'contain'}}/>}</div>;}
 if(!tool)return null;
 // No countdown preview on Yippee Ki Yay (Jessica, 2026-12-20):
 // the timer's display IS the countdown video (TimerVideo), which
 // is already on the overlay — standing at the full value when
 // paused, counting when running. A static StyledTimer preview at
 // the dynamite spot would sit on top of the live video at the
 // same z-index and hide it: pressing Start with a card already up
 // showed only a frozen "00:30" while the video counted behind it,
 // and the video only became visible when another button changed
 // the selection. The preview adds nothing here — the video is the
 // display — so for this project a countdown gets no preview.
 // Other projects keep their code-countdown preview. The id must
 // be a real id: a project with no id is not Yippee (and a stubbed
 // import would make the constant undefined, which would otherwise
 // match an id-less project).
 if(tool.type==="countdown"&&project.id&&project.id===YIPPEE_KI_YAY_PROJECT_ID)return null;
 // The scoreboard marks always land in the frame's four corner
 // boards (Jessica, 2026-12-17). The preview shows the tool's
 // appearance in the editor, so the marks always render here —
 // the live overlay's own rule (marks only while a question card
 // is up) is enforced by QuestionCards on the overlay itself,
 // not by the editor preview: a preview computed from the
 // scoreboard's own state alone could never see a question card
 // up, so gating it here would blank every scoreboard preview.
 if(infoTypes.includes(tool.type))return <GameInfoOverlay tool={tool} project={project} state={state||freshCardState()} frameVisible={true}/>;
 // Card tools preview as the REAL card (FittedCard, positioned by the
 // card design) — never the generic tool run, which positions by
 // overlayResult, a field the card renderer does not read. A preview
 // that follows a different placement than the card itself is how a
 // staged quiz card could look dragged in-session yet be back at its
 // design position after reload, and vanish when the preview closed.
 if(isCardTool(tool)){
  // A provided state is the card's live truth: when it says the card
  // is cleared, the preview renders NO card — never the sample-question
  // design render below, which exists only for stateless appearance
  // checks (the press-3 ghost card, 2026-11-12: the state cleared but
  // this preview kept a pool question standing on the overlay).
  if(state&&cardPhase(project,tool,state)==='hidden')return null;
  const ownQuestions=Array.isArray(tool.config.questions)?tool.config.questions as Array<Record<string,unknown>>:[];
  const text=tool.type==='blank-card'?String(tool.config.text||'Your text appears here'):(questionPool(project,tool)[0]?.question||String(ownQuestions[0]?.question||ownQuestions[0]?.prompt||'Your question appears here'));
  return <div style={{position:"absolute",inset:0,pointerEvents:"none"}}><FittedCard project={project} tool={tool} text={text} shownAt={Date.now()}/></div>;
 }
 const questions=Array.isArray(tool.config.questions)?tool.config.questions:[];
 const run:Run={id:0,at:Date.now(),control,tool,question:questions[0],reveal:false,result:String((Array.isArray(tool.config.items)?tool.config.items[0]:null)||"Preview")};
 return <div style={{position:"absolute",inset:0,pointerEvents:"none"}}><ToolRun run={run} assets={project.assets} index={0} count={1} live={false} slug={project.slug}/></div>;
}


function MediaRun({asset,onEnd,silent=false}:{asset:ProjectAsset;onEnd:()=>void;silent?:boolean}) {
  const media=useRef<HTMLMediaElement|null>(null);
  const [blocked,setBlocked]=useState(false);
  const [failed,setFailed]=useState(false);
  // Whether this asset is meant to have sound at all (its own
  // sound flag, defaulting to on for video/audio). A sound-off
  // asset plays muted by design and never attempts an unlock. A
  // silent surface (the published overlay, whose sound all plays
  // through the game's audio page) forces every run muted the
  // same way.
  const soundOn=!silent&&(asset.edits?.sound??["audio","video"].includes(mediaKind(asset)));
  // A fired media run (Play Opener countdown, Drop video) must play
  // WITH sound, not sit paused on a black frame until the overlay
  // is clicked (Jessica, 2026-12-22). playWithSound (lib/
  // audio-unlock.ts) tries with sound and falls back to muted
  // visuals on block, so the picture keeps playing while the sound
  // is blocked — and the retry below re-attempts with sound every
  // half second, so the sound starts the instant the overlay is
  // unlocked (a click, or the browser granting autoplay), with no
  // new trigger needed. No trigger is ever lost.
  useEffect(()=>{const element=media.current;if(!element)return;element.volume=Math.max(0,Math.min(1,(asset.edits?.volume??80)/100));element.muted=!soundOn;element.loop=asset.edits?.loop??false;
    if(!soundOn){ void element.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true)); return; }
    void playWithSound(element, true).then((result)=>{ if(result==="sounded")setBlocked(false); else setBlocked(true); });
  },[asset.edits?.volume,asset.edits?.sound,asset.edits?.loop]);
  // While blocked, keep re-attempting with sound: the overlay may
  // be unlocked at any moment, and the sound must start then —
  // not wait for the host to fire the clip again.
  useEffect(()=>{if(!blocked||failed||!soundOn)return;const timer=setInterval(()=>{const element=media.current;if(!element)return;void playWithSound(element, true).then((result)=>{ if(result==="sounded")setBlocked(false); });},500);return()=>clearInterval(timer);},[blocked,failed,soundOn]);
  const start=()=>{const element=media.current;if(!element)return;if(!soundOn){ void element.play().then(()=>setBlocked(false)).catch(()=>setFailed(true)); return; } element.muted=false;void playWithSound(element, true).then((result)=>{ if(result==="sounded")setBlocked(false); else setFailed(true); });};
  // No "Enable audio" button on the audience overlay (Jessica,
  // 2026-12-17 20:26): a fired media run must play with sound, not
  // wait behind a button the user never put there. Any gesture on
  // the overlay document itself starts it with sound at once, with
  // no visible UI — and the run itself is the dashboard trigger, so
  // every new run already tries audible play.
  useEffect(()=>{if(!blocked||failed)return;window.addEventListener("pointerdown",start);window.addEventListener("keydown",start);return()=>{window.removeEventListener("pointerdown",start);window.removeEventListener("keydown",start);};},[blocked,failed]);
  return <>{mediaKind(asset)==="video" ? <video ref={media as import("react").Ref<HTMLVideoElement>} aria-label={asset.name} src={asset.url} autoPlay playsInline style={{width:"100%",height:"100%",objectFit:"contain"}} onEnded={onEnd} onError={()=>setFailed(true)}/> : <audio ref={media as import("react").Ref<HTMLAudioElement>} aria-label={asset.name} src={asset.url} autoPlay onEnded={onEnd} onError={()=>setFailed(true)}/>}
    {failed && <p role="alert">Unable to play {asset.name}. Reload the overlay to refresh its media.</p>}
  </>;
}

function motionStyle(run:Run):import("react").CSSProperties{
 const result=run.control.overlayResult,exit=!!run.exitingAt,mode=exit?result?.exit:result?.entrance,seconds=exit?result?.exitSeconds:result?.entranceSeconds;
 if(!mode||mode==='none'||!seconds)return {};
 return {animation:`overlay-${mode} ${Math.min(5,seconds)}s ${exit?'reverse':'normal'} both`};
}

// The frame's timer (Jessica, 2026-12-17/18): whenever the whole
// 1920x1080 frame shows on the overlay, a timer is on the dynamite
// at the exact placement — 173x56 at (874, 937), the DYNAMITE_BOX
// above — and it never leaves that placement. It is not something
// that appears and disappears with draws: frame up = timer on the
// dynamite, always, at the same spot. The ONLY thing that ever
// changes is the value: a running countdown run supplies its live
// remaining (the host's Start / pause control starts it, the
// duration is the host's choice), and with no run active the timer
// shows the host's configured duration, standing still. Placement,
// size, and position are locked — the render pins them here, so no
// saved placement, no control position, and no staging drag can
// ever move it. The background is forced opaque so the live timer
// covers the frame art's baked-in "30:00" exactly: one clean timer,
// never doubled digits.
function FrameTimer({project,runs,frameVisible,cardShowing,timerVideo}:{project:Project;runs:Run[];frameVisible:boolean;cardShowing:boolean;timerVideo:RuntimeTimerVideo|null}){
 const [now,setNow]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),100);return()=>clearInterval(timer);},[]);
 if(!frameVisible||!cardShowing)return null;
 const countdownTools=project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&t.type==='countdown');
 if(!countdownTools.length)return null;
 const activeRun=runs.find(r=>r.tool?.type==='countdown');
 const tool=activeRun?.tool??countdownTools[0];
 const total=Number(tool.config.seconds)||10;
 // Yippee Ki Yay (Jessica, 2026-12-20): the code countdown is
 // replaced by the timer video. When the toggle is Question (the
 // default) the video plays in the dynamite spot, standing at the
 // full value until Start is pressed; when the toggle is Clip the
 // video plays in the clip card's timer screen instead, so nothing
 // renders here. Other projects keep the code countdown below.
 if (project.id === YIPPEE_KI_YAY_PROJECT_ID && timerVideo) {
   if (timerVideo.target !== 'question') return null;
   return <div style={{ position: "absolute", left: DYNAMITE_BOX.x + "%", top: DYNAMITE_BOX.y + "%", width: DYNAMITE_BOX.width + "%", height: DYNAMITE_BOX.height + "%", zIndex: 55, pointerEvents: "none" }}>
     <TimerVideo src={timerVideo.src} target="question" running={timerVideo.running} remaining={timerVideo.remaining} seconds={timerVideo.seconds} at={timerVideo.at} fit="fill" />
   </div>;
 }
 let remaining=total;
 if(activeRun){
  remaining=activeRun.timerState?Math.max(0,Math.ceil(activeRun.timerState.remaining-(activeRun.timerState.running?Math.max(0,now-activeRun.timerState.at)/1000:0))):Math.max(0,Math.ceil(total-(now-activeRun.at)/1000));
 }
 return <StyledTimer tool={{...tool,config:{...tool.config,placement:DYNAMITE_BOX,appearance:{...(tool.config.appearance as Record<string,unknown>||{}),transparentBackground:false}}}} remaining={remaining} total={total}/>;
}

export default function RuntimeActionLayers({ runtime, project, live = false, ccssEntitled, onTimerExpired, liveCardStates, silent = false }: { runtime: ReturnType<typeof useRuntimeActions>; project: Project; live?: boolean; ccssEntitled?: boolean; onTimerExpired?: (toolId: string) => void; liveCardStates?: Record<string, CardState>; silent?: boolean }) {
  // A run keeps the control exactly as it was when fired. In the
  // draft/review surfaces the project on screen is the living one,
  // so render each run with its control's CURRENT record: a
  // committed change — a drag in the stage review writing a new
  // overlayResult — then moves the run that is already showing,
  // instead of leaving it standing at the position it was fired
  // from (the ghost copy left after a drag, 2026-11-04). The
  // published overlay (live) keeps the fire-time snapshot exactly.
  const shown=(run:Run):Run=>{ if(live)return run; const current=(project.controls||[]).find(c=>c.id===run.control.id); return current&&current!==run.control?{...run,control:current}:run; };
  const displayRuns=runtime.runs.map(shown);
  const toolRuns=displayRuns.filter(run=>run.tool);
  // The card states the frame and the timer read. In the draft they
  // are the runtime's own (the dashboard fires locally, so the
  // runtime holds the truth). On the LIVE overlay the card actions
  // travel through the server (the published dashboard posts card
  // commands to the card server, never through this runtime's fire),
  // so the runtime's card states are never updated live — the timer
  // gating below read them and concluded no card was ever showing,
  // so the timer never appeared even with a question on the frame
  // (the staged pieces not functioning together as a working whole,
  // Jessica 2026-12-17). When the live card states are passed in,
  // they win per tool and the local states are only the fallback —
  // so the frame, the scoreboard, and the timer all read the same
  // live truth the cards themselves render from.
  const cardStates = liveCardStates ? { ...runtime.cardStates, ...liveCardStates } : runtime.cardStates;
  // The question-card frame is visible only while a drawn card sits
  // on it — and the timer belongs to the frame, so it renders
  // whenever the frame is up (Jessica, 2026-12-17/18): frame up =
  // timer on the dynamite, always, at its glued spot (FrameTimer
  // below). The frame stays once drawn, so the timer ALSO needs a
  // card actually showing: frameVisible alone is sticky through a
  // clear and would leave the timer up with no question.
  const frameVisible=isQuestionCardFrameVisible(project,cardStates);
  const cardShowing=isAnyCardShowing(project,cardStates);
  return <><QuestionCards project={project} states={cardStates}/><FrameTimer project={project} runs={displayRuns} frameVisible={frameVisible} cardShowing={cardShowing} timerVideo={runtime.timerVideo}/>{toolRuns.map((run,index)=><ToolRun key={run.id} run={run} assets={project.assets} index={index} count={toolRuns.length} live={live} slug={project.slug} ccssEntitled={ccssEntitled} onTimerExpired={onTimerExpired ?? runtime.onTimerExpired} frameVisible={frameVisible} cardShowing={cardShowing} spinCount={run.tool?.type==='wheel'?(run.spinNumber||0):0}/>)}{displayRuns.filter(run=>run.message).map(run=><div key={run.id} role="status" style={{position:"absolute",left:"20%",top:"10%",width:"60%",zIndex:40,padding:"1rem",background:"#101b32",color:"white",textAlign:"center"}}>{run.message}</div>)}{runtime.flash && <div aria-label="Triggered effect" style={{position:"absolute",inset:0,background:"#20e8ff44",zIndex:50,pointerEvents:"none"}}/>}
    {/* A placed letter board ALWAYS stands on the overlay with its
    tiles (Jessica, 2026-12-13 — the real game's board is always
    visible; it is the game). Wiring it to a Show button marks it
    triggerOnly (lib/build-controls.ts), which used to hide it here
    entirely — so a placed board showed nothing at all, in any state.
    triggerOnly is for pop-up tools; a board that is placed stands,
    and the fired board adds nothing (ToolRun returns null for it),
    so there is no double render. */}
    {project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&t.type==='blank-board').map(tool=><section key={tool.id} aria-label={tool.name} style={{position:'absolute',inset:0,zIndex:5}}><BoardSurface tool={tool} project={project}/></section>)}
    {displayRuns.map(run => run.tool ? null : run.compositionId ? (() => {
      const composition = project.compositions?.find(c => c.id === run.compositionId);
      return composition ? <CompositionPlayer key={run.id} composition={composition} assets={project.assets} placement={run.control.overlayResult || defaultOverlayResult} startedAt={run.at} onEnd={() => runtime.remove(run.id)} silent={silent}/> : null;
    })() : run.asset ? <div key={run.id} style={{position:"absolute",...(run.control.overlayResult?{left:run.control.overlayResult.x+"%",top:run.control.overlayResult.y+"%",width:run.control.overlayResult.width+"%",height:run.control.overlayResult.height+"%"}:{inset:0}),zIndex:run.control.overlayResult?.layer??20,...motionStyle(run)}}>{["video","audio"].includes(mediaKind(run.asset)) ? <MediaRun asset={run.asset} onEnd={()=>runtime.remove(run.id)} silent={silent}/> : <img src={run.asset.url} alt={run.asset.name} style={{width:"100%",height:"100%",objectFit:"contain",...overlayAssetStyle({...run.asset,edits:{...run.asset.edits,placement:undefined}})}}/>}</div> : null)}
  </>;
}


