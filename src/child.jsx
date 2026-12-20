import { createRoot } from 'react-dom/client';
import { StudioAccess } from './Access.jsx';
import { Family } from './main.jsx';

// A device handed to a child must not reopen a parent session with Back.
if (import.meta.env.MODE !== 'pages') sessionStorage.removeItem('doodle-parent-tab');

createRoot(document.querySelector('#root')).render(
  <StudioAccess studio="child"><Family studio="child"/></StudioAccess>
);
