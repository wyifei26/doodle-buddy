import { createRoot } from 'react-dom/client';
import { ArrowRight } from 'lucide-react';
import { artUrl } from './shared.js';
import './style.css';
import './family.css';
import './access.css';

function Home() {
  return <main className="welcome">
    <img className="mascot" src={artUrl('bunny')} alt=""/>
    <h1>Doodle Buddy</h1>
    <p>Take turns drawing together. <span>Who’s here today?</span></p>
    <div className="doors">
      <a href="./child/">
        <span className="story-art child"/>
        <span className="door-label"><strong>I’m an artist</strong><ArrowRight/><small>Pick a picture and start drawing.</small></span>
      </a>
      <a href="./parent/">
        <span className="story-art parent"/>
        <span className="door-label"><strong>I’m a parent</strong><ArrowRight/><small>Invite your child and draw along.</small></span>
      </a>
    </div>
    {import.meta.env.MODE === 'pages' && <small>Local demo · Both studios share this browser only. No sign-in or device pairing.</small>}
  </main>;
}

createRoot(document.querySelector('#root')).render(<Home/>);
