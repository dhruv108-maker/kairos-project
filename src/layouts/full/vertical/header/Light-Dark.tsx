import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { Moon } from "lucide-react";
import { useTheme } from "src/context/shadcntheme/ThemeContext";

type ViewTransitionHandle = { ready: Promise<void> };
type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionHandle;
};

const LightDark = () => {
  const { setTheme } = useTheme();
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
    setTheme("light");
  }, [setTheme]);

  const toggleTheme = async () => {
    // Kairos runs in strict light mode. Keep this control from switching the
    // application into an unsupported dark palette.
    const doc = document as ViewTransitionDocument;
    if (!doc.startViewTransition) {
      setTheme("light");
      return;
    }
    const transition = doc.startViewTransition(() => setTheme("light"));
    await transition.ready;
    document.documentElement.animate(
      { clipPath: ["inset(0 0 100% 0)", "inset(0)"] },
      { duration: 500, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" }
    );
  };

  if (!isMounted) return null;

  return (
    <Button
      variant="ghost"
      aria-label="Light appearance is enabled"
      title="Light appearance"
      className="h-10 w-10 rounded-full cursor-pointer hover:bg-primary/5"
      onClick={toggleTheme}
    >
      <Moon className="size-5" />
    </Button>
  );
};

export default LightDark;
