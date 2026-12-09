import { useRef } from 'react';

// The public bundle captures only a tap attempt; it contains no expected sequence or digest.
const enabled = process.env.REACT_APP_PRIVATE_SHORTCUT === 'true';
export default function PortfolioName() {
  const state = useRef({ taps: [], last: 0, waiting: false });
  if (!enabled) return <h1>Clinston<br/>Antony<span>.</span></h1>;
  const letters = (word, offset) => [...word].map((letter, index) => (
    <button type="button" key={offset + index} data-tap-letter={offset + index}
      aria-label={word + ' letter ' + letter + ', position ' + (index + 1)}>{letter}</button>
  ));
  async function attempt(event) {
    const current = state.current;
    if (current.waiting) return;
    const button = event.target.closest?.('button[data-tap-letter]');
    const position = button?.dataset.tapLetter;
    if (position === undefined) { current.taps = []; return; }
    const now = Date.now();
    if (now - current.last > 5000 || now < current.last) current.taps = [];
    current.last = now;
    current.taps.push(Number(position));
    if (current.taps.length !== 4) return;
    const pattern = current.taps;
    current.taps = [];
    current.waiting = true;
    try {
      // Even a verified match only navigates to the existing server-gated sign-in page.
      const result = await fetch('/private/shortcut/check', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pattern }),
      });
      if (result.ok) window.location.assign('/private/');
    } catch { /* The private bookmark remains available if the network is offline. */ }
    finally { current.waiting = false; }
  }
  return <h1 className="portfolio-name-shortcut" aria-label="Clinston Antony" onClick={attempt}>
    {letters('Clinston', 0)}<br/>{letters('Antony', 8)}<span>.</span>
  </h1>;
}
