import { useEffect, useRef } from 'react';
import { makeTapMatcher, readTapPattern } from './tapShortcut.mjs';

// No pattern is a credential. This optional shortcut merely loads the server-gated sign-in route.
const enabled = process.env.REACT_APP_PRIVATE_SHORTCUT === 'true';
export default function PortfolioName() {
  const matcher = useRef(null);
  useEffect(() => {
    if (!enabled) return undefined;
    const load = () => {
      let browserStorage;
      try { browserStorage = window.localStorage; } catch { /* Device storage can be disabled. */ }
      matcher.current = makeTapMatcher(readTapPattern(browserStorage));
    };
    load();
    // A change in the private dashboard in another tab should apply on return.
    window.addEventListener('pageshow', load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('pageshow', load);
      window.removeEventListener('storage', load);
    };
  }, []);
  if (!enabled) return <h1>Clinston<br/>Antony<span>.</span></h1>;
  const letters = (word, offset) => [...word].map((letter, index) => (
    <span key={offset + index} data-tap-letter={offset + index}>{letter}</span>
  ));
  return <h1 className="portfolio-name-shortcut" aria-label="Clinston Antony" onClick={event => {
    // A touch or pointer click counts; the title remains a normal heading for assistive technology.
    const wordPosition = event.target.dataset.tapLetter;
    if (wordPosition !== undefined && matcher.current?.(Number(wordPosition))) {
      window.location.assign('/private/');
    } else if (wordPosition === undefined) {
      matcher.current?.(-1);
    }
  }}>
    {letters('Clinston', 0)}<br/>{letters('Antony', 8)}<span>.</span>
  </h1>;
}
