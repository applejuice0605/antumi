import type { Squad, Task } from '@antumi/protocol'
import { perform, setTaskStarting, useCore } from '../core-store'
import type { ChatSurface } from './chat-surface'

export function taskPlanActions(
  task: Task, tasks: Record<string, Task>, planOnly: boolean, squad: Squad | null, onStarted?: (id: string) => void
): Pick<ChatSurface, 'squadStart' | 'savePlan'> {
  return {
    // The squad's own leader planned it: approving starts the squad on the plan, in the mode picked
    // when planning began (none where each developer has its own), the leader going on from there.
    squadStart: squad && task.status === 'pending' && planOnly && task.dependsOn.every((id) => tasks[id]?.status === 'done')
      ? {
          name: squad.name,
          start: async (item) => {
            if (useCore.getState().startingTasks.includes(task.id)) return
            setTaskStarting(task.id, true)
            try {
              const started = await perform((rpc) => rpc.call('squads.start', {
                id: task.id, squadId: squad.id, ...(task.launch.permissionMode ? { permissionMode: task.launch.permissionMode } : {}), allowBypass: true,
                plan: { stageId: item.stageId, requestId: item.requestId }
              }))
              if (started) onStarted?.(task.id)
            } finally {
              setTaskStarting(task.id, false)
            }
          }
        }
      : undefined,
    savePlan: planOnly
      ? async (item) => {
          await perform((rpc) => rpc.call('tasks.savePlan', { id: task.id, stageId: item.stageId, requestId: item.requestId }))
        }
      : null
  }
}
