"use client";
import OverlayAsset from "../../../../components/OverlayAsset";
import YouTubeOverlayPlayer from "../../../../components/YouTubeOverlayPlayer";
import type { YouTubeState } from "../../../../lib/youtube";
import { isYoutubePackageArt } from "../../../../lib/youtube";
import { useParams } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { hydrateProjectAssets } from "../../../../lib/asset-store";
import { assetPlaced } from "../../../../lib/asset-filing";
import { toolStyle, ToolArtwork, overlayToolPlacement } from "../../../../components/GameToolEditor";
import { GameInfoOverlay } from "../../../../components/GameInfoTools";
import { StandingToolFace } from "../../../../components/StandingToolFace";
import { cardPhase, freshCardState } from "../../../../lib/question-cards";
import { overlayBackgroundHidden } from "../../../../lib/overlay-background";
import BackdropTextLayer from "../../../../components/BackdropText";
import { assetBackdropText, assetPromptText } from "../../../../lib/backdrop-text";
import {useLiveCards} from "../../../../components/useLiveCards";
import {useLiveBank} from "../../../../components/useLiveBank";
import {BankDisplay} from "../../../../components/BankDisplay";
import {useLiveAudio} from "../../../../components/useLiveAudio";
import {DjDeckEngine,DjDeckVisual} from "../../../../components/DjDeckPlayer";
import {SoundBoardEngine,SoundBoardVisual} from "../../../../components/SoundBoardPlayer";
import {BoardArtwork} from "../../../../components/BoardDesigner";
import {WheelDisplay,DiceDisplay,CoinDisplay,wheelColors,wheelVariant} from "../../../../components/ChanceTools";
import {chanceArtUrl,wheelFaceArtUrl} from "../../../../lib/chance-art";
import RuntimeActionLayers, { useRuntimeActions } from "../../../../components/RuntimeActionLayers";
import { loadPublishedProjectFromServer, Project, ProjectAsset, ProjectEvent } from "../../../../lib/project";

function assetEditStyle(asset: ProjectAsset) {
  const e=asset.edits||{};
  return { transform:`translate(${e.offsetX||0}px,${e.offsetY||0}px) scale(${e.zoom||1}) rotate(${e.rotation||0}deg) scaleX(${e.flipX?-1:1}) scaleY(${e.flipY?-1:1})`, opacity:e.opacity??1, filter:`brightness(${e.brightness??100}%) contrast(${e.contrast??100}%) saturate(${e.saturation??100}%) blur(${e.blur??0}px)` };
}

export default function PublishedProject() {
  const { slug } = useParams<{ slug: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState("");
  const [youtubeState, setYoutubeState] = useState<YouTubeState | null>(null);
  const runtime = useRuntimeActions(project);
  const cards=useLiveCards(slug);
  const banks=useLiveBank(slug);
  const audio=useLiveAudio(slug);
  // A pad's clip ending is the overlay reporting a fact, not a host
  // command (Jessica, 2026-12-21): the clip ended on its own, so the
  // pad must mark itself stopped — otherwise the host's next press
  // stops it instead of playing it. The overlay has no host key, so
  // it cannot send stop-pad; it reports "pad-ended" instead, and the
  // server only ever stops a playing pad on that report, never starts
  // one. Fire-and-forget: the 500ms poll picks the new state up, and
  // a failed report just leaves the old behaviour (the pad stays
  // marked playing until the host presses it).
  const reportPadEnded = async (toolId: string, padId: string) => {
    try { await fetch(`/api/live/${encodeURIComponent(slug)}/audio`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ toolId, action: "pad-ended", arg: padId }) }); } catch { /* the pad stays marked playing; the host's next press stops it */ }
  };
  const fireRef = useRef(runtime.fire); fireRef.current = runtime.fire;
  const resetRef = useRef(runtime.resetGame); resetRef.current = runtime.resetGame;
  const resetTurnRef = useRef(runtime.resetTurn); resetTurnRef.current = runtime.resetTurn;
  const [flash, setFlash] = useState(false); const [activeBackgroundKey, setActiveBackgroundKey] = useState<string | null>(null); const [activeTools, setActiveTools] = useState<any[]>([]); const [chainAsset, setChainAsset] = useState<ProjectAsset | null>(null); const [triviaQuestion, setTriviaQuestion] = useState<any>(null); const [triviaRevealed, setTriviaRevealed] = useState(false); const [triviaTool, setTriviaTool] = useState<any>(null); const [usedTrivia, setUsedTrivia] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    (async () => {
      let draft: Project | null = null;
      try { draft = await loadPublishedProjectFromServer(slug); } catch(error) { if(!cancelled)setLoadError(error instanceof Error?error.message:"Could not load the published experience."); } finally { if(!cancelled)setLoading(false); }
      const published = draft;
      if (cancelled) return;
      setProject(published || null);
      if (!published) return;
      
      setTriviaTool((published.gameTools || []).find(tool => tool.type === "trivia-board" && tool.enabled && tool.inOverlayBuild) || null);
      // Populate active tools for overlay display (wheel, scoreboard, countdown, poll, etc.)
      setActiveTools((published.gameTools || []).filter(tool => tool.enabled && tool.inOverlayBuild && tool.type !== "trivia-board"));
      let cursor = 0;
      let initialized = false;
      const poll = async () => {
        try {
          const url = `/api/live/${encodeURIComponent(slug)}?${initialized ? `since=${cursor}` : "init=1"}`;
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) throw new Error("Live event service unavailable.");
          const data = await response.json();
          if (cancelled) return;
          if (!initialized && Array.isArray(data.usedTrivia)) setUsedTrivia(Object.fromEntries(data.usedTrivia.map((key:string) => [key, true])));
          initialized = true;
          cursor = data.cursor;
          for (const event of data.events || []) {
            if (event.type === "reset") { resetRef.current(); setYoutubeState(null); setTriviaQuestion(null); setTriviaRevealed(false); setUsedTrivia({}); continue; }
            // Reset Turn (Jessica, 2026-12-21): the host's
            // end-of-turn reset — the overlay goes back to the
            // beginning of a turn, and the clip card and the
            // displayed trivia question go with it. The used-trivia
            // marks stay: they are game progress, not turn state.
            if (event.type === "reset-turn") { resetTurnRef.current(); setYoutubeState(null); setTriviaQuestion(null); setTriviaRevealed(false); continue; }
            if (event.type === "youtube" && event.payload) { setYoutubeState(event.payload as YouTubeState); continue; }
            if (event.type === "youtube-feedback") continue;
            if (event.type === "trivia" && event.payload) {
              const payload = event.payload;
              if (payload.action === "question") {
                setTriviaQuestion(payload);
                setTriviaRevealed(false);
                if (Number.isInteger(payload.categoryIndex) && Number.isInteger(payload.questionIndex)) setUsedTrivia(prev => ({ ...prev, [`${payload.categoryIndex}:${payload.questionIndex}`]: true }));
              } else if (payload.action === "answer") {
                // The answer travels only in this reveal event (the question
                // event no longer carries it), so merge it into the question
                // already on screen instead of keeping the earlier payload.
                setTriviaQuestion((current:any) => current ? { ...current, ...payload } : payload);
                setTriviaRevealed(true);
              } else if (payload.action === "close") {
                setTriviaQuestion(null);
                setTriviaRevealed(false);
              }
              continue;
            }
            const control = published.controls.find(item => item.id === event.controlId);
            if (!control) {
              const ccssTool = published.gameTools.find(t => t.id === event.controlId && t.type === "city-crime-scene" && t.enabled);
              if (ccssTool && event.payload?.outcomes?.[ccssTool.id]?.result) {
                fireRef.current({ id: `ccss-${event.id}`, label: ccssTool.name, action: `tool.${ccssTool.id}`, detail: "City Crime Scene", toolIds: [ccssTool.id] } as ProjectEvent, event.payload.outcomes);
              }
              continue;
            }
            fireRef.current(control,event.payload?.outcomes);
          }
        } catch {} finally { if (!cancelled) timer = window.setTimeout(poll, 1000); }
      };
      void poll();
    })();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [slug]);
  if (!project) return <div className="runtime-page overlay-clean" role="status">{loading ? "Loading published experience…" : loadError || "Project not published."}</div>;
  const placedAssets = (project.assets || []).filter(asset => assetPlaced(asset) && (asset.url || asset.storageKey));
  const backgroundAsset = runtime.backgroundKey ? project.assets.find(asset => (asset.storageKey || asset.name) === runtime.backgroundKey) || placedAssets.find(asset => asset.role === "background") : placedAssets.find(asset => asset.role === "background");
  const layerAssets = placedAssets.filter(asset => asset.role !== "background" && !isYoutubePackageArt(asset.url));
  // Defect 1 (Jessica, 2026-12-17 21:20 CST): when a pull is triggered the main background is hidden and replaced by the question card — the card must not sit as a panel over the still-visible backdrop. The live card states win over the runtime's local ones (the card commands travel through the server, so the runtime's states are never updated live — the same merge RuntimeActionLayers reads). When the card is hidden (press 3) or a clip ends, the states clear and the looping background comes back.
  const liveCardStates = { ...runtime.cardStates, ...cards.states };
  const hideBackground = overlayBackgroundHidden(project, liveCardStates, youtubeState, runtime.backgroundOnly);
  return <main className={`runtime-page overlay-clean runtime-${project.theme}`} >{/* Background only (Jessica, 2026-12-17): when the host presses Background only, everything but the looping background video is hidden — the flag only suppresses rendering, nothing is removed, so pressing again brings back exactly what was showing. */}{backgroundAsset && !hideBackground && <OverlayAsset key={backgroundAsset.storageKey||backgroundAsset.name} asset={backgroundAsset} background playing forceMuted={runtime.backgroundMuted}/>}{!runtime.backgroundOnly && (<>{!hideBackground && backgroundAsset && assetBackdropText(backgroundAsset) && <BackdropTextLayer spec={assetBackdropText(backgroundAsset)!}/>}{!hideBackground && backgroundAsset && assetPromptText(backgroundAsset) && <BackdropTextLayer spec={assetPromptText(backgroundAsset)!} placement="lower"/>}  <>{activeTools.map((activeTool:any)=>{// A countdown is fire-only too (Yippee Ki Yay fix pass, 2026-12-17): its standing copy was a frozen StyledTimer at the full total beside the live fired copy, so the fired run is the timer's single owner.
if(activeTool.type==="countdown")return null;if(activeTool.type==="game-tool-list"){const shown=[cards.states,runtime.cardStates].some(source=>{const st=source?.[activeTool.id];return !!st&&cardPhase(project,activeTool,st)!=="hidden";});if(shown||activeTool.config?.triggerOnly)return null;return <GameInfoOverlay key={activeTool.id} tool={activeTool} project={project} state={cards.states[activeTool.id]||runtime.cardStates[activeTool.id]||freshCardState()}/>;}if(activeTool.type==="bank"){const bankState=banks.states[activeTool.id];if(!bankState?.visible)return null;return <div key={activeTool.id} className={`runtime-game-tool runtime-tool-${activeTool.type}`} style={{...toolStyle(activeTool),...overlayToolPlacement(activeTool)}}><ToolArtwork tool={activeTool} assets={project.assets}/><BankDisplay tool={activeTool} state={bankState}/></div>;}if(activeTool.type==="dj-deck"){const deckState=audio.deckStates[activeTool.id];if(!deckState?.visible)return null;return <div key={activeTool.id} className={`runtime-game-tool runtime-tool-${activeTool.type}`} style={{...toolStyle(activeTool),...overlayToolPlacement(activeTool)}}><ToolArtwork tool={activeTool} assets={project.assets}/><DjDeckVisual tool={activeTool} project={project} state={deckState}/></div>;}if(activeTool.type==="sound-board"){const soundState=audio.soundStates[activeTool.id];if(!soundState?.visible)return null;return <div key={activeTool.id} className={`runtime-game-tool runtime-tool-${activeTool.type}`} style={{...toolStyle(activeTool),...overlayToolPlacement(activeTool)}}><ToolArtwork tool={activeTool} assets={project.assets}/><SoundBoardVisual tool={activeTool} state={soundState}/></div>;}if(activeTool.config?.alwaysVisible!==true&&(activeTool.type==="plinko"||activeTool.type==="higher-lower"||activeTool.type==="cliffhanger"))return null;if(activeTool.type==="plinko"){return <div key={activeTool.id} className={`runtime-game-tool runtime-tool-${activeTool.type}`} style={{...toolStyle(activeTool),backgroundColor:"transparent",border:"none",padding:0,overflow:"hidden",...overlayToolPlacement(activeTool)}}><StandingToolFace tool={activeTool} project={project} fill/></div>;}// Fire-only tools never render as static panels here (Jessica, 2026-12-16): nothing sits on the overlay until the host fires it from the dashboard — the background excepted. ToolRun owns the wheel/dice/coin-toss/poll/trivia-list/board when fired, and QuestionCards owns the scoreboard's one copy. QuestionCards also owns the question-card / card-list draws and YouTubeOverlayPlayer owns the YouTube tool, so those never render a standing panel either — a standing panel for one of them is just its dark #101827 toolStyle box with nothing in it, the unexplained black tile layered on the overlay (Jessica, 2026-12-17 20:25 CST).
if(activeTool.type==="random-picker"&&(activeTool.config?.dashboardOnly===true||activeTool.config?.source==="images"||activeTool.config?.triggerOnly===true))return null;if(activeTool.type==="blank-board"||activeTool.type==="wheel"||activeTool.type==="dice"||activeTool.type==="coin-toss"||activeTool.type==="poll"||activeTool.type==="trivia-list"||activeTool.type==="youtube"||activeTool.type==="card-list"||activeTool.type==="question-card")return null;if(activeTool.type==="scoreboard")return null;return <div key={activeTool.id} className={`runtime-game-tool runtime-tool-${activeTool.type}`} style={{...toolStyle(activeTool),...overlayToolPlacement(activeTool)}}><ToolArtwork tool={activeTool} assets={project.assets}/>{activeTool.type==="wheel" && <WheelDisplay colors={wheelColors((activeTool.config||{}) as Record<string,unknown>)} textColor={String((activeTool.config?.appearance as Record<string,unknown>)?.textColor||"#14213a")} entries={(Array.isArray(activeTool.config?.segments)?activeTool.config.segments:[]).map(String)} result="" preview artSrc={chanceArtUrl(activeTool,project.assets)} faceSrc={wheelFaceArtUrl(activeTool,project.assets)} variant={wheelVariant((activeTool.config||{}) as Record<string,unknown>)}/>}{activeTool.type==="random-picker" && <StandingToolFace tool={activeTool} project={project}/>}{activeTool.type==="poll" && <><small>{activeTool.config?.question || activeTool.name}</small><div>{(activeTool.config?.options || []).map((x:any)=><span key={x}>{x}</span>)}</div></>}{activeTool.type==="dice" && <DiceDisplay faceColor={String(activeTool.config?.faceColor||"#f5faff")} pipColor={String(activeTool.config?.pipColor||"#102132")} result={1} sides={Math.min(100,Math.max(2,Math.floor(Number(activeTool.config?.sides)||6)))} preview/>}{activeTool.type==="scoreboard" && <><small>SCOREBOARD</small><div>{(activeTool.config?.entries || activeTool.config?.teams || activeTool.config?.players || []).map((t:any,i:number)=>{const live=(runtime.cardStates?.[activeTool.id]?.scores?.[t.id] ?? cards.states?.[activeTool.id]?.scores?.[t.id] ?? t.score ?? 0);return <div key={i} style={{display:"flex",justifyContent:"space-between"}}><span>{t.name || t}</span><strong>{live}</strong></div>;})}</div></>}{activeTool.type==="coin-toss" && <CoinDisplay faceColor={String(activeTool.config?.faceColor||"#ffd166")} textColor={String((activeTool.config?.appearance as Record<string,unknown>)?.textColor||"#382608")} preview ready/>}{activeTool.config?.alwaysVisible===true && (activeTool.type==="plinko"||activeTool.type==="higher-lower"||activeTool.type==="cliffhanger") && <StandingToolFace tool={activeTool} project={project}/>}</div>;})}</><>{triviaTool && !triviaTool.config.triggerOnly && !triviaQuestion && <div className="runtime-jeopardy" style={triviaTool?overlayToolPlacement(triviaTool):undefined}><BoardArtwork tool={triviaTool} project={project} playing/><div className="runtime-jeopardy-grid">{(triviaTool.config?.categories || []).map((cat:any,ci:number)=><div className="runtime-jeopardy-column" key={`${cat.name}-${ci}`}><div className="runtime-jeopardy-category">{cat.name}</div>{(cat.questions || []).map((q:any,qi:number)=>{ const used=!!usedTrivia[`${ci}:${qi}`]; return <div className={`runtime-jeopardy-value ${used ? "used" : ""}`} key={`${q.value}-${qi}`} style={used ? { opacity:.28 } : undefined}>{used ? "USED" : `${q.value}`}</div>; })}</div>)}</div></div>}{triviaQuestion?.prompt && <div className="runtime-trivia" style={triviaTool?overlayToolPlacement(triviaTool):undefined}><div className="runtime-trivia-category">{triviaQuestion.category}</div><div className="runtime-trivia-value">{triviaQuestion.value}</div><div className="runtime-trivia-question">{triviaQuestion.prompt}</div>{triviaRevealed && <div className="runtime-trivia-answer"><span>ANSWER</span>{triviaQuestion.answer}</div>}{triviaQuestion.source && <div className="runtime-trivia-source">Source: {triviaQuestion.source}</div>}</div>}</>{chainAsset && (chainAsset.type.toLowerCase().includes("video") ? <video src={chainAsset.url} className="runtime-chain-asset" autoPlay playsInline onEnded={()=>setChainAsset(null)}/> : chainAsset.type.toLowerCase().includes("audio") ? <audio src={chainAsset.url} autoPlay onEnded={()=>setChainAsset(null)}/> : <img src={chainAsset.url} alt={chainAsset.name} className="runtime-chain-asset"/>)}<div className="runtime-project-assets">{layerAssets.map((asset,index)=><OverlayAsset key={(asset.storageKey||asset.name)+index} asset={asset} className="runtime-project-media"/>)}</div><RuntimeActionLayers runtime={runtime} project={project} live liveCardStates={cards.states}/><YouTubeOverlayPlayer state={youtubeState} slug={slug} timerVideo={runtime.timerVideo} onStatus={(feedback)=>{ if (feedback.status === "ended") setYoutubeState(null); }} />{project.gameTools.filter(t=>t.enabled&&t.type==="dj-deck").map(t=><DjDeckEngine key={`engine-${t.id}`} project={project} tool={t} state={audio.deckStates[t.id]}/>)}{project.gameTools.filter(t=>t.enabled&&t.type==="sound-board").map(t=><SoundBoardEngine key={`engine-${t.id}`} project={project} tool={t} state={audio.soundStates[t.id]} onPadEnded={reportPadEnded}/>)}</>)}</main>;
}
