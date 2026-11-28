// The look shared by the home page and the testing page.
export const styles = `<style>
  :root { color-scheme: light dark; --bg: #f6f6f4; --text: #1d1d1b; --muted: #6b6b66; --line: #ddddd8; --accent: #2f7d4f; }
  @media (prefers-color-scheme: dark) { :root { --bg: #1b1c1a; --text: #ecece8; --muted: #a0a09a; --line: #333431; --accent: #6cc48f; } }
  body { margin: 0 auto; max-width: 900px; padding: 16px; background: var(--bg); color: var(--text); font: 16px/1.45 system-ui, sans-serif; }
  h1 { font-size: 1.3rem; margin: 0 0 12px; }
  .line { padding: 8px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; white-space: pre-wrap; }
  .meta { display: block; font-size: .85rem; color: var(--muted); }
  #empty[hidden] { display: none; }
  .source { margin: 0 0 8px; font-size: .85rem; }
  .channel { color: var(--accent); font-weight: 600; }
  .author { font-weight: 600; color: var(--text); }
  main { padding-bottom: 230px; }
  .row + .row { margin-top: 8px; }
  #voiceChannel { flex: 1 1 200px; min-width: 0; }
  form { position: fixed; left: 0; right: 0; bottom: 0; padding: 12px 16px; background: var(--bg); border-top: 1px solid var(--line); }
  .row { display: flex; flex-wrap: wrap; gap: 8px; max-width: 900px; margin: 0 auto; }
  select, input, button { font: inherit; padding: 8px; color: var(--text); background: transparent; border: 1px solid var(--line); border-radius: 6px; }
  option { color: #1d1d1b; background: #fff; }
  input { flex: 1 1 200px; min-width: 0; }
  button { cursor: pointer; border-color: var(--accent); color: var(--accent); font-weight: 600; }
  #error { max-width: 900px; margin: 0 auto 6px; color: #c0392b; }
  /* Stays at the top while scrolling, because the page jumps down to the newest message. */
  #top { position: sticky; top: 0; z-index: 1; margin-bottom: 12px; padding-bottom: 8px; background: var(--bg); border-bottom: 1px solid var(--line); }
  #account { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-bottom: 4px; }
  #account [hidden] { display: none; }
  #accountName { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
  .button { padding: 8px; border: 1px solid var(--accent); border-radius: 6px; color: var(--accent); font-weight: 600; text-decoration: none; }
  #top summary { padding: 4px 0; cursor: pointer; color: var(--accent); font-weight: 600; }
  #languageSearch { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; }
  #languageStatus { margin: 6px 0; font-size: .85rem; color: var(--muted); }
  /* A short scrolling list, so the search box and the fixed form both stay in view. */
  #languageList { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 2px 12px; max-height: 30vh; margin: 0; padding: 0; overflow-y: auto; overscroll-behavior: contain; overflow-wrap: anywhere; list-style: none; }
  #languageList[hidden] { display: none; }
  #gamesStatus { margin: 6px 0; font-size: .85rem; color: var(--muted); }
  /* Scrolls by itself, like the language list, so the fixed form can't cover the end of it. */
  #gamesList { max-height: 35vh; overflow-y: auto; overscroll-behavior: contain; overflow-wrap: anywhere; }
  #gamesList[hidden] { display: none; }
  .game { padding: 8px 0; border-top: 1px solid var(--line); }
  .game ol { margin: 4px 0 0; padding: 0; list-style: none; }
  .game li { padding: 2px 0; }
  .game .language { font-weight: 600; }
  .game .right { color: var(--accent); font-weight: 600; }
</style>`;
