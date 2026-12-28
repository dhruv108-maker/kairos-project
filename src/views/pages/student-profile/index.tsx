import StudentProfile from "./StudentProfile";
import AadhaarVerificationCard from "@/components/user-profile/AadhaarVerificationCard";

export default function StudentProfilePage() {
  return (
    <div className="space-y-6">
      <StudentProfile />
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-8 sm:px-6">
        <AadhaarVerificationCard />
      </div>
    </div>
  );
}
