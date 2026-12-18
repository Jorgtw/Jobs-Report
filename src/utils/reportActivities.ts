import type { ProjectChecklistItem } from '../types';

/** A snapshot keeps a report understandable even if the project task is later edited or removed. */
export interface ReportActivity {
  id: string;
  text: string;
}

/** Toggle a task for this report without changing the project's shared checklist. */
export function toggleReportActivity(selected: ReportActivity[], task: ProjectChecklistItem): ReportActivity[] {
  if (selected.some(item => item.id === task.id)) {
    return selected.filter(item => item.id !== task.id);
  }
  return [...selected, { id: task.id, text: task.text }];
}

/** Prepare report text for exports without changing the saved description. */
export function reportWorkText(description: string, activities: ReportActivity[] = [], notes = ''): string {
  return [description.trim(), ...activities.map(item => `- ${item.text.trim()}`).filter(item => item !== '- '), notes.trim()]
    .filter(Boolean)
    .join('\n');
}
