import { VerificationPage } from "../features/verification/VerificationPage";
import { ResearchPage } from "../features/research/ResearchPage";
import { AtlasPage } from "../features/atlas/AtlasPage";
import {
  createBrowserRouter,
  RouterProvider,
} from "react-router-dom";

import { MainLayout } from "../layouts/MainLayout/MainLayout";
import { HomePage } from "../pages/HomePage/HomePage";
import { ArticlePage } from "../pages/ArticlePage/ArticlePage";
import { MarketsPage } from
  "../pages/MarketsPage/MarketsPage";

import { SettingsPage } from
  "../pages/SettingsPage/SettingsPage";

import { SavedPage } from
  "../pages/SavedPage/SavedPage";

import { CommunityPage } from
  "../pages/CommunityPage/CommunityPage";

import { AdminPage } from
  "../pages/AdminPage/AdminPage";
import { EconomyPage } from
  "../pages/EconomyPage/EconomyPage";

import { TechnologyPage } from
  "../pages/TechnologyPage/TechnologyPage";

import { AnalysisPage } from
  "../pages/AnalysisPage/AnalysisPage";

import { GeopoliticsPage } from
  "../pages/GeopoliticsPage/GeopoliticsPage";


  import { EnergyPage } from
  "../pages/EnergyPage/EnergyPage";

import { GlobalPage } from "../pages/GlobalPage/GlobalPage";
import { EventDetailPage } from "../features/events/pages/EventDetailPage";
import { RegisterPage } from "../features/events/pages/RegisterPage";
import { ModerationPage } from "../features/events/moderation/ModerationPage";


  const router = createBrowserRouter([
  {
    element: <MainLayout />,

    children: [
      { path: "/verificacion", element: <VerificationPage /> },
      { path: "/atlas", element: <AtlasPage /> },
      { path: "/investigacion", element: <ResearchPage /> },
      {
        path: "/",
        element: <HomePage />,
      },{
  path: "/geopolitica",
  element: <GeopoliticsPage />,
},
{
  path: "/ajustes",
  element: <SettingsPage />,
},{
  path: "/admin",
  element: <AdminPage />,
},{
  path: "/economia",
  element: <EconomyPage />,
},{
  path: "/global",
  element: <GlobalPage />,
},
      {
        /* "Abrir mapa" del inicio apunta aquí. */
        path: "/mapa",
        element: <GlobalPage />,
      },
      {
        path: "/evento/nuevo",
        element: <RegisterPage />,
      },
      {
        path: "/moderacion",
        element: <ModerationPage />,
      },
      {
        path: "/evento/:id",
        element: <EventDetailPage />,
      },
      {
        path: "/noticia/:slug",
        element: <ArticlePage />,
      },{
  path: "/tecnologia",
  element: <TechnologyPage />,
},{
  path: "/comunidad",
  element: <CommunityPage />,
},{
  path: "/analisis",
  element: <AnalysisPage />,
},
{
  path: "/energia",
  element: <EnergyPage />,
},
      {
  path: "/mercados",
  element: <MarketsPage />,
},{
  path: "/guardados",
  element: <SavedPage />,
},
    ],
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
