import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { MainLayout } from './layouts/MainLayout';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AssistantPage } from './pages/AssistantPage';
import { LoginPage, ProfilePage, SignupPage } from './pages/AuthPages';
import { HomePage } from './pages/HomePage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { MatchCentrePage } from './pages/MatchCentrePage';
import { MatchesListPage } from './pages/MatchesListPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/live"
            element={
              <MatchesListPage
                mode="live"
                title="Live Matches"
                subtitle="Real-time simulated matches updating instantly over WebSockets"
              />
            }
          />
          <Route
            path="/upcoming"
            element={
              <MatchesListPage
                mode="upcoming"
                title="Upcoming Matches"
                subtitle="Scheduled simulated fixtures ready to start"
              />
            }
          />
          <Route
            path="/completed"
            element={
              <MatchesListPage
                mode="completed"
                title="Completed Matches"
                subtitle="Archived final scorecards and match results"
              />
            }
          />
          <Route path="/matches/:matchId" element={<MatchCentrePage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/assistant" element={<AssistantPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute requireAdmin>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

export default App;
