import { RouterProvider } from 'react-router';
import router from './routes/Router';
import Aurora from './components/Aurora';
import './css/globals.css';
import { useCallback, useEffect, useMemo, useState } from "react";

function App() {
  return (
    <div className="relative isolate min-h-screen">
    
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 min-h-screen overflow-hidden">
        <Aurora
          className="h-full w-full"
          colorStops={["#f6c8aa", "#ffb187", "#896bff"]}
          amplitude={1}
          blend={0.5}
          height={0.45}
          speed={1}
          glow={0.6}
          scale={1}
          brightness={1}
          layers={1}
          direction="top"
          opacity={1}
          mouseInteraction
          intro
          lightMode={false}
        />
      </div>
      <div className="relative z-10 min-h-screen">
        <RouterProvider router={router} />
      </div>
    </div>
  );
}

export default App;
