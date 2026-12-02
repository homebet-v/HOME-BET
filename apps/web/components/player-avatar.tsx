const columns = 5;
const rows = 2;

export function PlayerAvatar({ playerId, kairo = false, className = "size-10" }: { playerId: string; kairo?: boolean; className?: string }) {
  // The trailing random bits of the player UUID keep the assignment stable.
  const seed = Number.parseInt(playerId.slice(-8), 16);
  const index = Number.isFinite(seed) ? seed % (columns * rows) : 0;
  const column = index % columns;
  const row = Math.floor(index / columns);
  return <span aria-hidden="true" className={`block shrink-0 rounded-full bg-slate-800 ring-1 ring-inset ring-white/20 ${className}`} style={{
    backgroundImage: kairo ? 'url("/images/avatars/player-kairo.webp")' : 'url("/images/avatars/player-animals.webp")',
    backgroundSize: `${columns * 100}% ${rows * 100}%`,
    backgroundPosition: `${column / (columns - 1) * 100}% ${row / (rows - 1) * 100}%`,
    backgroundRepeat: "no-repeat",
  }} />;
}
