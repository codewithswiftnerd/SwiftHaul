import { BRAND } from '../../brand.js';
import HomeA from './home/HomeA.jsx';
import HomeB from './home/HomeB.jsx';

export default function Home() {
  return BRAND.key === 'b' ? <HomeB /> : <HomeA />;
}
