import { RouterProvider } from 'react-router';
import router from './routes/Router';
import { GradientAnimation } from "@/components/ui/gradient-animation";
import './css/globals.css';

function App() {
  return (
    <div className="relative isolate min-h-screen">
      <GradientAnimation className="fixed inset-0 z-0 min-h-[32rem]" />
      <div className="relative z-10 min-h-screen">
        <RouterProvider router={router} />
      </div>
    </div>
  );
}

export default App;
