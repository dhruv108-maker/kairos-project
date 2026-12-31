import { RouterProvider } from 'react-router';
import router from './routes/Router';
import Aurora from './components/Aurora';
import './css/globals.css';
import { useCallback, useEffect, useMemo, useState } from "react";

function App() {
  return (
    <div className="relative isolate min-h-screen">
    
      <div className="relative z-10 min-h-screen">
        <RouterProvider router={router} />
      </div>
    </div>
  );
}

export default App;
