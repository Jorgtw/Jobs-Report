// Only select from workers already authorized for the message's company.
export function selectRecipientIds(
  authorizedIds: string[], senderId: string, targetType: string,
  targetId: string | null, projectWorkerIds?: string[]
): string[] {
  return authorizedIds.filter(id => {
    if (id === senderId) return false;
    if (targetType === 'all' || targetType === 'role') return true;
    if (targetType === 'user') return !!targetId && id === targetId;
    if (targetType === 'project') return !!targetId && (projectWorkerIds || []).includes(id);
    return false;
  });
}
