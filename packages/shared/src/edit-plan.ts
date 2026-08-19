export interface EditPlan {
  planId: string;
  projectId: string;
  outputName: string;
  outputDir: string;
  actions: Array<{
    type: 'trim' | 'scale' | 'crop' | 'filter';
    clipId: string;
    start: number;
    duration?: number;
    params?: Record<string, string | number | boolean>;
  }>;
}

export function validateEditPlan(value: unknown): value is EditPlan {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const plan = value as Record<string, unknown>;

  return (
    typeof plan.planId === 'string' &&
    typeof plan.projectId === 'string' &&
    typeof plan.outputName === 'string' &&
    typeof plan.outputDir === 'string' &&
    Array.isArray(plan.actions) &&
    plan.actions.every((action) => {
      if (typeof action !== 'object' || action === null) {
        return false;
      }
      const a = action as Record<string, unknown>;
      return (
        typeof a.type === 'string' &&
        typeof a.clipId === 'string' &&
        typeof a.start === 'number' &&
        (a.duration === undefined || typeof a.duration === 'number')
      );
    })
  );
}
