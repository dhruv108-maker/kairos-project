import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CheckCircle2, MailCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import AuthFrame from "@/components/auth/AuthFrame";
import { apiRequest } from "@/api/kairos-client";

const VerifyEmail = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [verified, setVerified] = useState(false);

  const verify = async () => {
    if (!token || isVerifying) return;
    setError("");
    setMessage("");
    setIsVerifying(true);
    try {
      const result = await apiRequest<{ message: string }>("/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ token }),
      });
      setMessage(result.message);
      setVerified(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "This verification link is invalid or expired. Request a new one below.");
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <AuthFrame
      asideEyebrow="Account verification"
      asideTitle="Email verification is temporarily paused."
      asideDescription="Kairos account registration currently does not require an email verification link. Faculty accounts still require institutional approval."
      footer={<>Already verified? <Link to="/auth/auth2/login" className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground">Sign in</Link></>}
    >
      <div className="mb-7">
        <div className="mb-5 flex size-11 items-center justify-center rounded-md border bg-muted">
          {verified ? <CheckCircle2 className="size-5" /> : <MailCheck className="size-5" />}
        </div>
        <p className="text-sm font-medium text-muted-foreground">EMAIL VERIFICATION PAUSED</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{verified ? "Email confirmed" : "Verification paused"}</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {verified ? "Your email address has been verified. You can now continue to sign in if your account is active." : "Email verification is temporarily disabled. Return to sign in with your account credentials."}
        </p>
      </div>

      {message && <Alert className="mb-5"><AlertTitle>Update</AlertTitle><AlertDescription>{message}</AlertDescription></Alert>}
      {error && <Alert variant="destructive" className="mb-5"><AlertDescription>{error}</AlertDescription></Alert>}

      {!verified && token && (
        <Button type="button" size="lg" className="w-full" onClick={verify} disabled={isVerifying}>
          {isVerifying ? "Verifying email…" : "Confirm email address"}
        </Button>
      )}


      {verified && <Button className="mt-2 w-full" onClick={() => { window.location.href = "/auth/auth2/login"; }}>Continue to sign in</Button>}
    </AuthFrame>
  );
};

export default VerifyEmail;
