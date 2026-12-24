import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { AccountPage } from "./pages/AccountPage";
import { HomePage } from "./pages/HomePage";
import { MissingPage } from "./pages/MissingPage";
import { RoomsPage } from "./pages/RoomsPage";

// The call code is the heaviest part, so other pages load without it.
const RoomPage = lazy(() => import("./pages/RoomPage"));

export function App() {
  return (
    <Suspense fallback={<p className="p-8 text-muted">Opening the room…</p>}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<AccountPage key="login" mode="login" />} />
        <Route path="/signup" element={<AccountPage key="signup" mode="signup" />} />
        <Route path="/rooms" element={<RoomsPage />} />
        <Route path="/dashboard" element={<Navigate to="/rooms" replace />} />
        <Route path="/room/:roomId" element={<RoomPage />} />
        <Route path="*" element={<MissingPage />} />
      </Routes>
    </Suspense>
  );
}
