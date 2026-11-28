// There's one voice connection per server and one audio player, so only one feature may use voice at a time.
// A feature claims voice before it joins and gives it back when it's done.
const owners = new Map<string, { owner: string }>();

// Returns a release function, or null if another feature holds voice on this server.
// Calling release more than once is safe: it never frees a claim made after it.
export function claimVoice(guildId: string, owner: string): (() => void) | null {
  if (owners.has(guildId)) return null;
  const claim = { owner };
  owners.set(guildId, claim);
  return () => {
    if (owners.get(guildId) === claim) owners.delete(guildId);
  };
}

// Who holds voice on this server right now, or null if nobody does.
export function voiceOwner(guildId: string) {
  return owners.get(guildId)?.owner ?? null;
}
