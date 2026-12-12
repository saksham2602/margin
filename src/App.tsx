import { Landing } from './landing/Landing';
import { Reader } from './read/Reader';
import { useRoute } from './lib/router';

export function App() {
  const { path } = useRoute();
  return path.startsWith('/read') ? <Reader /> : <Landing />;
}
