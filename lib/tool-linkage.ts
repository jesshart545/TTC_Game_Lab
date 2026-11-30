import { timerAction } from './timer-controls';
import type { Project } from './project';

type GameTool = Project['gameTools'][number];

/**
 * One definition of "this tool is part of the game" and "this tool is
 * linked to a dashboard button", shared by the publish readiness checks
 * (lib/build-readiness), the workflow spine (lib/workflow-progress) and
 * Jewel's reply guard (lib/ai-edit-validation) so the three can never
 * disagree about whether a tool has a button.
 *
 * The population is the one build-readiness has always iterated: a tool
 * the creator has made part of their game — enabled, and in the
 * dashboard toolbox or placed in the overlay build. Shelf-only tools are
 * unused options (Jessica, 2026-11-14): they owe nothing. An Off-Stream
 * Multiplayer Game Night has no host and no dashboard at all, so no tool
 * in one can owe a button.
 */
export function inGameTools(project: Project): GameTool[] {
  if (!project || project.kind === 'multiplayer') return [];
  return (project.gameTools || []).filter(tool => tool.enabled && (tool.inToolbox || tool.inOverlayBuild));
}

/** True when some dashboard control actually drives this tool. */
export function toolLinkedToDashboard(project: Project, tool: GameTool): boolean {
  const controls = project?.controls || [];
  return controls.some(control => {
    if (control.toolIds?.includes(tool.id)) return true;
    if (control.action === `tool.${tool.id}` || control.action === `coin.cycle.${tool.id}`) return true;
    const timer = timerAction(control.action || '');
    if (timer && timer.toolId === tool.id) return true;
    if (control.action?.startsWith('cards.') && control.action.endsWith('.' + tool.id)) return true;
    if (control.action === 'sequence' && control.chain?.some(step => step.kind === 'control' && controls.some(candidate => candidate.id === step.refId && candidate.toolIds?.includes(tool.id)))) return true;
    return false;
  });
}

/** The in-game tools the host still cannot press a button for. */
export function unlinkedInGameTools(project: Project): GameTool[] {
  return inGameTools(project).filter(tool => !toolLinkedToDashboard(project, tool));
}
