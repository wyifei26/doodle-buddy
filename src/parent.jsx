import { createRoot } from 'react-dom/client';
import { StudioAccess } from './Access.jsx';
import { Family } from './main.jsx';
import { Invite } from './Invite.jsx';
import { Review } from './Review.jsx';
import { Preferences } from './Preferences.jsx';
import { PairDevice } from './PairDevice.jsx';

createRoot(document.querySelector('#root')).render(
  <StudioAccess studio="parent">
    <Family studio="parent" Invite={Invite} Review={Review} Preferences={Preferences} PairDevice={PairDevice}/>
  </StudioAccess>
);
