import { linkProps } from '../lib/router';

export function Wordmark({ size = 'sm' }: { size?: 'sm' | 'xl' }) {
  if (size === 'xl')
    return (
      <span className="wordmark wordmark--xl" aria-hidden>
        <span className="wordmark__rule" />
        Margin
      </span>
    );
  return (
    <a className="wordmark" {...linkProps('/')} aria-label="Margin, home">
      <span className="wordmark__rule" />
      Margin
    </a>
  );
}
