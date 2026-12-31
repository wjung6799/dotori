// Fired on window by an office queue page (placement requests, family
// messages) after it answers something, so the sidebar in PortalShell reloads
// its counts instead of still showing what was waiting when the page opened.
export const QUEUES_CHANGED = 'portal:queues-changed';
