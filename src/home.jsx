import { DisplaySettings } from './DisplaySettings.jsx';
import { useTranslation } from './display.js';
import { createRoot } from 'react-dom/client';
import { ArrowRight } from 'lucide-react';
import { artUrl } from './shared.js';
import './style.css';
import './family.css';
import './access.css';

function Home() {
  const t = useTranslation();
  return <main className="welcome">
    <DisplaySettings/>
    <img className="mascot" src={artUrl('bunny')} alt=""/>
    <h1>Doodle Buddy</h1>
    <p>{t('Take turns drawing together.')} <span>{t('Who’s here today?')}</span></p>
    <div className="doors">
      <a href="./child/">
        <span className="story-art child"/>
        <span className="door-label"><strong>{t('I’m an artist')}</strong><ArrowRight/><small>{t('Pick a picture and start drawing.')}</small></span>
      </a>
      <a href="./parent/">
        <span className="story-art parent"/>
        <span className="door-label"><strong>{t('I’m a parent')}</strong><ArrowRight/><small>{t('Invite your child and draw along.')}</small></span>
      </a>
    </div>
    {import.meta.env.MODE === 'pages' && <small>{t('Local demo · Both studios share this browser only. No sign-in or device pairing.')}</small>}
  </main>;
}

createRoot(document.querySelector('#root')).render(<Home/>);
