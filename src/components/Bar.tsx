import { useEffect, useState, type ReactNode } from 'react';
import { Island } from './Island';
import { Wordmark } from './Wordmark';

export function Bar({ children, center }: { children?: ReactNode; center?: ReactNode }) {
  // A hairline appears once the page has scrolled under the bar.
  const [under, setUnder] = useState(false);
  useEffect(() => {
    const on = () => setUnder(window.scrollY > 4);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={`bar ${under ? 'is-under' : ''}`}>
      <div className="bar__left">
        <Wordmark />
        {center}
      </div>
      <Island />
      <div className="bar__right">{children}</div>
    </header>
  );
}
