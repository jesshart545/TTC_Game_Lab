"use client";

import { useSupportBridge, requestResearchOpen } from "../../../lib/support-client";
import { realProjectTools } from "../../../lib/tool-content";
import {runSequence,loadSequenceProgress,saveSequenceProgress,isBackgroundMuteSequence,sequenceDrivesCard,sequenceNextIndex,type SequenceProgress} from "../../../lib/sequences";
import { yippeeWheelDrawTarget } from "../../../lib/yippee-wheel-draw";
import {controlLabel,controlButtonStyle,infoTypes} from "../../../lib/game-tools";
import {RemoteTopBar,controlGlyph} from "../../../components/DashboardRemote";
import {GameInfoHostPanel} from "../../../components/GameInfoTools";
import CliffhangerHostPanel from "../../../components/CliffhangerHostPanel";
import CityCrimeSceneHostPanel from "../../../components/CityCrimeSceneHostPanel";
import CityCrimeSceneHostStage from "../../../components/CityCrimeSceneHostStage";
import PickerHostPanel from "../../../components/PickerHostPanel";
import QuestionHostPanel from "../../../components/QuestionHostPanel";
import GoogleSearch from "../../../components/GoogleSearch";
import {useLiveCards} from "../../../components/useLiveCards";
import {useLiveBank} from "../../../components/useLiveBank";
import {BankHostPanel} from "../../../components/BankHostPanel";
import {useLiveAudio} from "../../../components/useLiveAudio";
import {DjDeckHostPanel} from "../../../components/DjDeckHostPanel";
import {SoundBoardHostPanel} from "../../../components/SoundBoardHostPanel";
import {cardControl} from "../../../lib/question-cards";
import TimerValuePicker from "../../../components/TimerValuePicker";
import { singleTimerTool, timerAction } from "../../../lib/timer-controls";
import YouTubeHostPanel, { YouTubeLiveControls } from "../../../components/YouTubeHostPanel";
import type { YouTubeClipCard } from "../../../lib/youtube";
import { safeYoutubePlacement, clipCardCycleCommand, clipCardStepCommand } from "../../../lib/youtube";
import { useParams } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { loadPublishedProjectFromServer, Project, ProjectEvent, YIPPEE_KI_YAY_PROJECT_ID } from "../../../lib/project";

export default function PublishedDashboard() {
  const { slug } = useParams<{ slug: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState("");
  const [status, setStatus] = useState("");
  const [hostKey, setHostKey] = useState("");
  const sequence=useRef<AbortController|null>(null);
  // Per-press progress survives a reload, a remount or a new tab
  // (loaded once per mount from browser storage, saved after every
  // press): an in-memory-only position restarted every cycle at step
  // 1 whenever the page reloaded between presses, so the Trivia
  // button kept re-running its draw step instead of advancing to
  // reveal, then hide (2026-12-17).
  const [sequenceProgress]=useState<SequenceProgress>(()=>loadSequenceProgress());
  const [sequenceRunning,setSequenceRunning]=useState(false);
  // Published-dashboard wheel draw (Yippee Ki Yay, Jessica,
  // 2026-12-22): the landed segment from the last wheel spin,
  // read from the control POST response. The wheel draw runs
  // after the spin and needs the segment to pick the pool.
  const lastWheelOutcome=useRef<string | null>(null);
  useEffect(()=>()=>sequence.current?.abort(),[]);
  const cards=useLiveCards(slug,hostKey);
  const banks=useLiveBank(slug,hostKey);
  const audio=useLiveAudio(slug,hostKey);
  const [activeTrivia, setActiveTrivia] = useState<{categoryIndex:number;questionIndex:number} | null>(null);
  const [usedTrivia, setUsedTrivia] = useState<Record<string, boolean>>({});
  // Auto clip flow (Yippee Ki Yay, Jessica, 2026-12-30): when a
  // wheel spin draws a clip-category title, the title is handed to
  // the YouTube panel, which searches it on its own — the host
  // only picks from the results. The nonce makes each draw a fresh
  // hand-off, so the panel searches once per draw. Only the spin's
  // clip draw sets this; every other landing leaves it alone.
  const [autoClipSearch, setAutoClipSearch] = useState<{title:string;nonce:number} | null>(null);
  const autoClipNonce = useRef(0);
  const [resetConfirm, setResetConfirm] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const queryKey = new URLSearchParams(window.location.search).get("key") || "";
    if (/^[a-f0-9]{64}$/.test(queryKey)) {
      // The key rides in state for this visit and is stored only once
      // the server accepts it (useLiveCards persists a proven key);
      // writing it to storage up front would let a stale link
      // overwrite a good stored key.
      window.history.replaceState(null, "", window.location.pathname);
      setHostKey(queryKey);
    } else {
      setHostKey(window.localStorage.getItem(`ttc-live-host-${slug}`) || "");
    }
    (async () => {
      let draft: Project | null = null;
      try { draft = await loadPublishedProjectFromServer(slug); } catch(error) { if(!cancelled)setLoadError(error instanceof Error?error.message:"Could not load the published experience."); } finally { if(!cancelled)setLoading(false); }
      if (!cancelled) { setProject(draft); }
    })();
    return () => { cancelled = true; };
  }, [slug]);
  async function post(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!hostKey) throw new Error("Open the private dashboard link from your builder to enable controls.");
    const response = await fetch(`/api/live/${encodeURIComponent(slug)}`, { method: "POST", headers: { "Content-Type": "application/json", "x-host-key": hostKey }, body: JSON.stringify(body) });
    if (!response.ok) {
      // A rejected key is dead — a republish used to rotate it, and a
      // reissue elsewhere replaces it. Drop the stored copy and the
      // in-memory key so the dashboard stops sending a key the server
      // will never accept and instead tells the host to re-open it
      // from the builder, where a fresh link is issued.
      if (response.status === 403) { try { if (window.localStorage.getItem(`ttc-live-host-${slug}`) === hostKey) window.localStorage.removeItem(`ttc-live-host-${slug}`); } catch {} setHostKey(""); }
      throw new Error((await response.json()).error || "Trigger failed.");
    }
    const data = await response.json() as Record<string, unknown>;
    // Published-dashboard wheel draw (Yippee Ki Yay, Jessica,
    // 2026-12-22): the server returns the control outcomes, and a
    // wheel outcome carries `segments` — that is the landed segment
    // the draw needs. Keep the latest one for the trigger below.
    const outcomes = data.outcomes as Record<string, { result?: unknown; segments?: unknown }> | undefined;
    if (outcomes) {
      for (const outcome of Object.values(outcomes)) {
        if (outcome && Array.isArray(outcome.segments) && typeof outcome.result === "string") {
          lastWheelOutcome.current = outcome.result;
        }
      }
    }
    return data;
  }
  // The Clip Card button's next step, from the LIVE YouTube state
  // (Jessica, 2026-12-20): the host stages a clip on the Clip Card,
  // then the button displays and plays it, and the next press hides
  // it — the next step is whatever the live card state says, so
  // it survives reloads and new tabs. Nothing staged means no next
  // step.
  async function clipCardNextCommand(): Promise<Record<string, unknown> | null> {
    if (!hostKey) throw new Error("Open the private dashboard link from your builder to enable controls.");
    const response = await fetch(`/api/live/${encodeURIComponent(slug)}/youtube?mode=status`, { headers: { "x-host-key": hostKey }, cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not check the Clip Card.");
    return clipCardCycleCommand(data.state ?? null, "US");
  }
  async function perform(control:ProjectEvent){
    if(!project)return;
    const card=cardControl(control.action);if(card){await cards.command(card.toolId,card.action);return;}
    // The Clip Card's step actions (Jessica, 2026-12-20): a step is a
    // YouTube command for the staged card, not a control event — the
    // dashboard posts the YouTube action and the overlay renders the
    // resulting youtube event. The step's own action is the command,
    // so it never needs the live state to run.
    if (control.action.startsWith('youtube.clip.')) {
      const body = clipCardStepCommand(control.action);
      if (!body) return;
      await post({ youtube: body });
      return;
    }
    // The YouTube button does nothing to fire: the video card is
    // already on the dashboard all the time (Jessica, 2026-12-17),
    // to be pushed to the overlay every time a video is added.
    if(project.gameTools.some(t=>t.type==='youtube'&&t.enabled&&(control.toolIds?.includes(t.id)||control.action===`tool.${t.id}`))){return;}
    // A timer value choice also updates the saved value on this
    // dashboard, so the timer-value picker shows the value the
    // retiming button (or the picker itself) just set — the live
    // server keeps the running value in its timer row; this only
    // updates the local display copy, the way the builder page
    // persists a timer.set into the tool config.
    const timerSet = timerAction(control.action);
    if(timerSet && timerSet.operation==='set' && timerSet.seconds!=null){
      const setToolId = timerSet.toolId, setSeconds = timerSet.seconds;
      setProject(current => current ? {...current, gameTools: current.gameTools.map(t => t.id===setToolId && t.type==='countdown' ? {...t, config: {...t.config, seconds: setSeconds}} : t)} : current);
    }
    await post({controlId:control.id});
  }
  async function trigger(control:ProjectEvent){
    if(!project)return;
    try{
      // The Clip Card button (Jessica, 2026-12-20 15:56–16:03 CST): it
      // calls the staged clip card to the published overlay — display
      // and play, then hide — driven by the LIVE card state, never
      // by a fixed chain position. The old chain played the Yippee
      // drop video instead of the card. The card appears full screen
      // over the background and stays up until the hide press; it
      // never hides on its own.
      if (project.id === YIPPEE_KI_YAY_PROJECT_ID && control.action === 'sequence' && !control.sequenceOnly && (control.label || '').trim().toLowerCase() === 'clip card') {
        const command = await clipCardNextCommand();
        if (!command) { setStatus("Stage a clip on the Clip Card first."); return; }
        await post({ youtube: command });
        setStatus(command.action === "display" ? "Clip Card displayed and playing on the overlay." : "Clip Card hidden from the overlay.");
        return;
      }
      if(control.action==='sequence'){
        if(sequence.current&&!sequence.current.signal.aborted)return;const controller=new AbortController();sequence.current=controller;setSequenceRunning(true);
        // Published-dashboard wheel draw (Yippee Ki Yay, Jessica,
        // 2026-12-22): the wheel is a 3-press cycle [show, spin,
        // hide] and the draw happens on the SPIN (press 2), not on
        // the show — drawing on the show would consume a pool item
        // for a category the wheel never landed on. Capture whether
        // this press is the spin BEFORE running, from the same
        // per-press index that drives the cycle itself.
        const isYippeeWheel = project.id === YIPPEE_KI_YAY_PROJECT_ID && (control.label || '').trim().toLowerCase() === 'wheel';
        let isSpin = false;
        if (isYippeeWheel) { try { isSpin = sequenceNextIndex(project, control, sequenceProgress) === 1; } catch { isSpin = false; } }
        setStatus('Running '+control.label+'. Keep this dashboard open.');
        try{await runSequence(project,control,perform,controller.signal,sequenceProgress);setStatus(controller.signal.aborted?'Sequence stopped. Completed actions remain in place.':control.label+(control.sequenceMode==='per-press'?' step completed. Press again for the next action.':' completed.'));
          // After a spin, draw from the landed category's pool and
          // show what was drawn in the status box — for a clip
          // category, the drawn title, so the host knows what to
          // search for on YouTube. The draw is private (the title
          // stays on the dashboard only, never the overlay) and the
          // no-repeat rule applies. A failed draw falls back to the
          // category alone, with no error text — failures are never
          // shown on the dashboard.
          if (isYippeeWheel && isSpin && !controller.signal.aborted) {
            const landed = lastWheelOutcome.current;
            if (landed) {
              const target = yippeeWheelDrawTarget(project, landed);
              if (target) {
                try {
                  const state = await cards.command(target.tool.id, target.action);
                  const drawn = (state as { question?: { question?: unknown } } | undefined)?.question?.question;
                  const title = typeof drawn === 'string' ? drawn : '';
                  setStatus(target.clip && title ? `Wheel → ${target.category} → ${title}` : `Wheel → ${target.category}`);
                  // Auto clip flow (Jessica, 2026-12-30): a clip
                  // draw with a title hands the title to the
                  // YouTube panel, which searches it on its own —
                  // the host only picks from the results. A
                  // non-clip draw, or a clip draw with no title,
                  // hands over nothing.
                  if (target.clip && title) setAutoClipSearch({ title, nonce: ++autoClipNonce.current });
                } catch {
                  setStatus(`Wheel → ${target.category}`);
                }
              } else {
                setStatus(`Wheel → ${landed}`);
              }
            }
          }
        }finally{saveSequenceProgress(sequenceProgress);if(sequence.current===controller){sequence.current=null;setSequenceRunning(false);}}
      }else{await perform(control);setStatus(control.label+(control.sequenceMode==='per-press'?' step completed. Press again for the next action.':' completed.'));}
    }catch(error){setStatus(error instanceof Error?error.message:'Could not complete this action.');}
  }
  async function triviaAction(action:"question"|"answer"|"close", categoryIndex?:number, questionIndex?:number) {
    if (!project) return;
    try {
      await post({ trivia: { action, categoryIndex, questionIndex } });
      if (action === "question" && categoryIndex !== undefined && questionIndex !== undefined) {
        setActiveTrivia({categoryIndex,questionIndex});
        setUsedTrivia(v => ({...v,[`${categoryIndex}:${questionIndex}`]:true}));
        setStatus("Question sent to the overlay.");
      } else if (action === "answer") setStatus("Answer revealed on the overlay.");
      else { setActiveTrivia(null); setStatus("Returned to the trivia board."); }
    } catch (error) { setStatus(error instanceof Error ? error.message : "Could not reach the live server."); }
  }
  async function resetGame() {
    try {
      await post({ resetGame: true });
      // A reset unmutes the background (the overlay's resetGame
      // clears the muted flag), so the Mute button's saved
      // per-press position is dropped too — the next press starts
      // at step 1 (mute) instead of running unmute on an already
      // unmuted overlay.
      if (project) for (const c of project.controls) { if (isBackgroundMuteSequence(project, c)) delete sequenceProgress[c.id]; }
      saveSequenceProgress(sequenceProgress);
      setActiveTrivia(null); setUsedTrivia({}); setResetConfirm(false);
      setStatus("Game reset. The overlay and every tool are back to the opening of the live.");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Could not reset the game."); }
  }
  // Reset Turn (Jessica, 2026-12-21): the host pushes this at the
  // end of each turn to bring the overlay back to the beginning of
  // a turn — backdrop and category list, clean — so a stale card,
  // timer or button position cannot break the next turn. One press,
  // no confirmation: the host needs it fast between turns. It never
  // touches the scoreboards or the game itself, and the current
  // trivia question clears while the used marks stay.
  async function resetTurn() {
    try {
      await post({ resetTurn: true });
      if (project) for (const c of project.controls) { if (sequenceDrivesCard(project, c)) delete sequenceProgress[c.id]; }
      saveSequenceProgress(sequenceProgress);
      setActiveTrivia(null);
      setStatus("Turn reset. The overlay is back to the beginning of a turn — the scoreboards and the game are untouched.");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Could not reset the turn."); }
  }
  useSupportBridge({
    context: { scope: `live:${slug}`, page: "host", stage: "live", assetCount: project?.assets.length || 0, toolCount: project ? realProjectTools(project).filter(tool => tool.type !== "youtube").length : 0, controlCount: project?.controls.length || 0, status: status || loadError || cards.error },
    slug, hostKey,
    navigate: target => { if (target === "web-research") { requestResearchOpen(); return true; } return false; },
  });
  if (!project) return <main className="published-dashboard"><h1>{loading ? "Loading published experience…" : loadError || "Project not published."}</h1></main>;
  const projectHost = typeof window !== "undefined" && window.location.hostname === `${project.slug}.${process.env.NEXT_PUBLIC_PROJECT_BASE_DOMAIN}`;
  const overlayPath = projectHost ? "/overlay" : `/published/${project.slug}/overlay`;
  const trivia = (project.gameTools || []).find(tool => tool.type === "trivia-board" && tool.enabled && tool.inOverlayBuild);
  const categories = Array.isArray(trivia?.config?.categories) ? trivia.config.categories as any[] : [];
  // The ONE timer this dashboard shows controls for (Jessica, 2026-12-18: one timer, one button, one value) — a document with a second enabled countdown tool rendered a second picker with a different value, so the picker below is one per project, never one per countdown tool.
  const timerTool = singleTimerTool(project);
  return <main className={`published-dashboard runtime-${project.theme}`}><header className="web-research-host-header"><div><small>TTCGameLab · HOST DASHBOARD</small><h1>{project.name}</h1><p>Control the approved live experience.</p></div><div className="web-research-host-actions"><a href={overlayPath} target="_blank" rel="noopener noreferrer">Open Overlay ↗</a></div></header><section className="dash-remote"><RemoteTopBar name={project.name}/><div className="published-reset"><button type="button" onClick={()=>void resetTurn()}>Reset turn</button>{!resetConfirm?<button type="button" onClick={()=>setResetConfirm(true)}>Reset game</button>:<div role="alert"><p>Reset the whole game to its opening? Everything showing on the overlay will clear, and every tool goes back to its starting state.</p><button type="button" onClick={()=>void resetGame()}>Yes, reset game</button><button type="button" onClick={()=>setResetConfirm(false)}>Keep playing</button></div>}</div><p role="status" className="dash-screen">{status}</p><h2>Live controls</h2><div className="dash-top-controls" aria-label="Live host controls — everything at hand"><div className="dash-control-box" aria-label="Overlay controls"><div className="published-controls">{project.controls.filter(control=>!control.sequenceOnly&&!isBackgroundMuteSequence(project,control)).map(control => <button type="button" key={control.id} style={controlButtonStyle(control)} onClick={() => trigger(control)}>{controlGlyph(project,control) && <span className="dash-glyph" aria-hidden="true">{controlGlyph(project,control)}</span>}<span className="dash-key-text"><strong>{controlLabel(project,control,cards.states)}</strong></span></button>)}</div>{project.gameTools.some(t=>t.type==="youtube"&&t.enabled) && <><div className="dash-zone-label" aria-hidden="true">Clip</div><YouTubeLiveControls slug={slug} hostKey={hostKey} /></>}{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&infoTypes.includes(t.type)).map(t=><GameInfoHostPanel key={t.id} tool={t} state={cards.states[t.id]} onCommand={cards.command}/>)}</div>{/* The right column (Jessica, 2026-12-22): the sound board box is cut down to end right below its pads, and the timer-value picker sits below it in the space that was empty inside the stretched sound board box. */}<div className="dash-right-column">{project.gameTools.filter(t=>t.enabled&&t.inToolbox&&t.type==="sound-board").map(t=><SoundBoardHostPanel key={t.id} project={project} tool={t} state={audio.soundStates[t.id]} onCommand={audio.command}/>)}{/* The timer-value picker (Jessica, 2026-12-18; always on the dashboard since 2026-12-20): the host picks 5/10/15/20/30, and the single timer button then starts and pauses it. It used to appear only while a question card was showing, so it vanished the moment the last card cleared — and the picker is the only way to set the value, so the host could not set it before calling a card or between cards. It is always on the dashboard now, whenever the timer tool exists. The picker renders nothing for a timer with no value buttons, so other projects are untouched. It sits in the right column below the sound board, under "Gamer Timer settings" (Jessica, 2026-12-21 20:06 CST — her exact words for the label). */}{timerTool && <><div className="dash-zone-label" aria-hidden="true">Gamer Timer settings</div><TimerValuePicker key={timerTool.id} project={project} tool={timerTool} onTrigger={trigger} /></>}</div></div>{project.gameTools.some(t=>t.type==="youtube"&&t.enabled) && <section className="dash-remote-module"><h2>Private YouTube tool</h2>{<YouTubeHostPanel canShow={true} hideDirectOverlayControls={project.id === YIPPEE_KI_YAY_PROJECT_ID} hideLiveControls={project.id === YIPPEE_KI_YAY_PROJECT_ID} autoSearch={autoClipSearch} autoClipFlow={project.id === YIPPEE_KI_YAY_PROJECT_ID} slug={slug} hostKey={hostKey} placement={safeYoutubePlacement(project.gameTools.find(tool=>tool.type==="youtube")?.config.placement)} card={project.gameTools.find(tool=>tool.type==="youtube")?.config.clipCard as YouTubeClipCard | undefined}/>}</section>}{!project.controls.length && !trivia && <p>No controls were published for this project.</p>}{sequenceRunning&&<button type="button" className="dash-stop" onClick={()=>sequence.current?.abort()}>Stop sequence</button>}</section>{project.gameTools.filter(t=>t.enabled&&t.inToolbox&&t.type==="cliffhanger").map(t=><CliffhangerHostPanel key={t.id} tool={t} slug={slug} hostKey={hostKey}/>)}{project.gameTools.filter(t=>t.enabled&&t.inToolbox&&t.type==="city-crime-scene").map(t=><CityCrimeSceneHostPanel key={t.id} tool={t} slug={slug} hostKey={hostKey}/>)}{project.gameTools.filter(t=>t.enabled&&t.inToolbox&&t.type==="city-crime-scene").map(t=><CityCrimeSceneHostStage key={`stage-${t.id}`} tool={t} slug={slug} hostKey={hostKey} assets={project.assets}/>)}{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&(t.type==="question-card"||t.type==="blank-card")&&!(project.id===YIPPEE_KI_YAY_PROJECT_ID&&t.type==="question-card")).map(t=><QuestionHostPanel key={t.id} project={project} tool={t} state={cards.states[t.id]} onCommand={cards.command}/>)}{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&t.type==="random-picker"&&t.config?.dashboardOnly!==true).map(t=><PickerHostPanel key={t.id} project={project} tool={t} state={cards.states[t.id]} onCommand={cards.command}/>)}{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&t.type==="bank").map(t=><BankHostPanel key={t.id} tool={t} state={banks.states[t.id]} onCommand={banks.command}/>)}{project.gameTools.filter(t=>t.enabled&&t.inToolbox&&t.type==="dj-deck").map(t=><DjDeckHostPanel key={t.id} project={project} tool={t} state={audio.deckStates[t.id]} onCommand={audio.command}/>)}{cards.error&&<p role="alert">{cards.error}</p>}{trivia && <section className="dash-remote-module"><h2>{trivia.name}</h2>{categories.length === 5 ? <><div className="published-trivia-grid">{categories.map((category:any, ci:number)=><div className="published-trivia-column" key={`${category.name}-${ci}`}><strong>{category.name}</strong>{(category.questions || []).slice(0,5).map((question:any, qi:number)=>{const key=`${ci}:${qi}`; const used=usedTrivia[key] || Boolean(question.used); return <button type="button" key={key} disabled={used} onClick={()=>triviaAction("question",ci,qi)}>{used ? "USED" : question.value}</button>})}</div>)}</div><div className="published-controls"><button type="button" disabled={!activeTrivia} onClick={()=>activeTrivia && triviaAction("answer",activeTrivia.categoryIndex,activeTrivia.questionIndex)}><span className="dash-key-text"><strong>SHOW ANSWER</strong></span></button><button type="button" disabled={!activeTrivia} onClick={()=>triviaAction("close")}><span className="dash-key-text"><strong>BACK TO BOARD</strong></span></button></div></> : <p>Generate five trivia categories in the builder before publishing.</p>}</section>}{/* Web search (Jessica, 2026-12-22): the web search goes to the
  very bottom of the dashboard. The host needs the game controls
  up top with no scrolling; the search is not a during-game
  control, so it goes last. */}<GoogleSearch slug={slug} hostKey={hostKey}/></main>;
}


