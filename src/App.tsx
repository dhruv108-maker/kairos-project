import { RouterProvider } from 'react-router';
import router from './routes/Router';
import './css/globals.css';
import UserPreferencesBootstrap from './context/preferences/UserPreferencesBootstrap';
import Aurora from './components/Aurora';

function App() {
  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <Aurora
          colorStops={["#7C6CFF", "#63C8E8", "#B6A0FF"]}
          amplitude={0.9}
          blend={0.82}
          height={0.52}
          speed={0.24}
          scale={0.78}
          glow={0.5}
          brightness={0.72}
          layers={3}
          direction="top"
          mouseInteraction
          intro
          opacity={0.42}
          lightMode
        />
      </div>
      <div className="relative z-10 min-h-screen">
        <UserPreferencesBootstrap />
        <RouterProvider router={router} />
      </div>
    </>
  );
}

export default App;
