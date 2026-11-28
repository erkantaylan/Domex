// Recent chat messages from the server, for the testing page on the dashboard.
// A ChatLine is plain data, so this file doesn't need discord.js: the bot turns each message into one.
export type ChatLine = { id: string; channel: string; author: string; text: string; time: number };

// Kept in memory only, so the list starts again each time the bot restarts.
const MAX_LINES = 1000;
const lines = new Map<string, ChatLine>();

export function addChatLine(line: ChatLine) {
  lines.set(line.id, line);
  while (lines.size > MAX_LINES) {
    const oldest = chatLines()[0];
    if (!oldest) break;
    lines.delete(oldest.id);
  }
}

// Oldest first.
export function chatLines() {
  return [...lines.values()].sort((a, b) => a.time - b.time);
}
