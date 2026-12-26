import { Toaster } from "@/components/ui/toaster";
import { ADMIN_SO_ADMIN } from "@/integrations/supabase/companies";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./components/AuthProvider";
import { WhatsAppGatekeeper } from "./components/WhatsAppGatekeeper";
import { ThemeProvider } from "./contexts/ThemeContext";
import { useEffect } from "react";
import { toast } from "sonner";
import { syncAudioSettings } from "@/hooks/use-audio-arena";
import { supabase } from "@/integrations/supabase/client";
import EntrarComoBarra from "@/components/EntrarComoBarra";
import PedidosLiberacaoBarra from "@/components/plantao/PedidosLiberacaoBarra";
import { instalarBloqueioEntrarComo } from "@/lib/entrarComo";

// "Entrar como" (28/10): mensagens/disparos bloqueados desde a primeira chamada
instalarBloqueioEntrarComo();
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import Admin from "./pages/Admin";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard"; // mantido como backup
import DashboardWolf from "./pages/DashboardWolf";
import DashboardFoco from "./pages/DashboardFoco";
import Atender from "./pages/Atender";
import CorretorPainel from "./pages/CorretorPainel";
import PainelCorretor from "./pages/PainelCorretor";
import MesaCorretor from "./pages/MesaCorretor";
import PainelEscolha from "./pages/PainelEscolha";
import LinkLead from "./pages/LinkLead";
import Discar from "./pages/Discar";
import AvisoPush from "./pages/AvisoPush";
import ManagerDashboard from "./pages/ManagerDashboard";
import ManagerV2 from "./pages/ManagerV2";
import ManagerV3 from "./pages/ManagerV3";
import ManagerV10 from "./pages/ManagerV10";
import Superintendente from "./pages/Superintendente";
import Diretoria from "./pages/Diretoria";
import ListaCury from "./pages/ListaCury";
import { Boundary } from "./components/manager-v10/Boundary";
import AnunciosV10 from "./pages/manager-v10/Anuncios";
import LeadsV10 from "./pages/manager-v10/Leads";
import LeadsNova from "./pages/manager-v10/LeadsNova";
import LeadsCentral from "./pages/manager-v10/LeadsCentral";
import CockpitGeral from "./pages/manager-v10/CockpitGeral";
import TropaV4 from "./pages/manager-v10/TropaV4";
import DispararV10 from "./pages/manager-v10/Disparar";
import PastasV10 from "./pages/manager-v10/Pastas";
import EstrategiaV10 from "./pages/manager-v10/Estrategia";
import IntegracaoFacebook, { IntegracaoGerente } from "./pages/admin/IntegracaoFacebook";
import { ConfiguracoesGerente } from "./components/config/Configuracoes";
import { DiscadorGestor } from "./components/discador/DiscadorDono";
import AnunciosGerente from "./components/anuncios/AnunciosGerente";
import PlantaoV10 from "./pages/manager-v10/Plantao";
import CoachIndex from "./pages/manager-v2/CoachIndex";
import CoachBroker from "./pages/manager-v2/CoachBroker";
import CampanhaIndex from "./pages/manager-v2/CampanhaIndex";
import CampanhaNova from "./pages/manager-v2/CampanhaNova";
import CampanhaDetalhe from "./pages/manager-v2/CampanhaDetalhe";
import LigaPage from "./pages/manager-v2/LigaPage";
import AnalisePage from "./pages/manager-v2/AnalisePage";
import PoolPage from "./pages/manager/PoolPage";
import { Loader2 } from "lucide-react";
import CommandCenter from "./pages/CommandCenter";
import UserManagement from "@/pages/UserManagement";
import AtribuirChips from "@/pages/admin/AtribuirChips";
import ColdPool from "@/pages/admin/ColdPool";
import Replicacao from "@/pages/admin/Replicacao";
import OuroAna from "@/pages/admin/OuroAna";
import Secretaria from "@/pages/Secretaria";
import ForcePasswordChange from "@/pages/ForcePasswordChange";
import MockupGerente from "@/pages/MockupGerente";

const queryClient = new QueryClient();

// Sincroniza sons customizados do banco → localStorage uma vez por sessão
// Garante que corretores e gestores toquem o som certo sem abrir configurações
function AudioSyncOnLoad() {
  useEffect(() => { syncAudioSettings(supabase); }, []);
  return null;
}

const LoadingScreen = () => (
  <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900">
    <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
  </div>
);

const ProtectedAdminRoute = ({ children }: { children: React.ReactNode }) => {
  const { session, role, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/login" />;
  if (role === "SECRETARY") return <Navigate to="/secretaria" />;
  // empresa em que admin é só o ADMIN: diretor e super voltam para a tela deles
  if (ADMIN_SO_ADMIN && role === "DIRECTOR") return <Navigate to="/diretor" />;
  if (ADMIN_SO_ADMIN && role === "SUPERINTENDENT") return <Navigate to="/super" />;
  if (role !== "SUPERINTENDENT" && role !== "ADMIN" && role !== "DIRECTOR") {
    if (role === "MANAGER") return <Navigate to="/manager" />;
    return <Navigate to="/dashboard" />;
  }
  return <>{children}</>;
};

const ProtectedManagerRoute = ({ children }: { children: React.ReactNode }) => {
  const { session, role, loading, mustChangePassword } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/login" />;
  // Super/admin PODEM entrar no painel do gerente — e o drill-down do painel
  // do superintendente (/manager?manager=<id>). So corretor/secretaria caem fora.
  if (role === "SECRETARY") return <Navigate to="/secretaria" />;
  if (role !== "MANAGER" && role !== "SUPERINTENDENT" && role !== "ADMIN" && role !== "DIRECTOR")
    return <Navigate to="/dashboard" />;
  if (mustChangePassword) return <Navigate to="/force-password-change" replace />;
  return <WhatsAppGatekeeper>{children}</WhatsAppGatekeeper>;
};

// Painel do superintendente (e admin): a visao de cima, com drill nos gerentes.
const ProtectedSuperRoute = ({ children }: { children: React.ReactNode }) => {
  const { session, role, loading, mustChangePassword } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/login" />;
  if (role === "SECRETARY") return <Navigate to="/secretaria" />;
  // empresa em que admin é só o ADMIN: diretor volta para a tela dele.
  // (Havia também "super → /super" aqui: dentro do próprio /super virava redirecionamento
  //  em loop e a tela ficava branca para o superintendente da planoego — 18/10.)
  if (ADMIN_SO_ADMIN && role === "DIRECTOR") return <Navigate to="/diretor" />;
  if (mustChangePassword) return <Navigate to="/force-password-change" replace />;
  if (role !== "SUPERINTENDENT" && role !== "ADMIN" && role !== "DIRECTOR") {
    if (role === "MANAGER") return <Navigate to="/manager" />;
    return <Navigate to="/dashboard" />;
  }
  return <>{children}</>;
};

// Tela do diretor: só diretor e admin (o admin enxerga pelo perfil DIRECTOR).
const ProtectedDiretorRoute = ({ children }: { children: React.ReactNode }) => {
  const { session, role, loading, mustChangePassword } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/login" />;
  if (mustChangePassword) return <Navigate to="/force-password-change" replace />;
  if (role !== "DIRECTOR" && role !== "ADMIN") return <Navigate to="/super" />;
  return <>{children}</>;
};

const ProtectedBrokerRoute = ({ children }: { children: React.ReactNode }) => {
  const { session, role, loading, mustChangePassword } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/login" />;
  if (role === "SUPERINTENDENT") return <Navigate to="/super" />;
  if (role === "ADMIN") return <Navigate to="/admin" />;
  if (role === "MANAGER") return <Navigate to="/manager" />;
  if (role === "SECRETARY") return <Navigate to="/secretaria" />;
  if (mustChangePassword) return <Navigate to="/force-password-change" replace />;
  return <WhatsAppGatekeeper>{children}</WhatsAppGatekeeper>;
};

// Discador: qualquer usuário logado abre; quem pode LIGAR é gated pela edge (ramal/licença).
const ProtectedDiscarRoute = ({ children }: { children: React.ReactNode }) => {
  const { session, loading, mustChangePassword } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/login" />;
  if (mustChangePassword) return <Navigate to="/force-password-change" replace />;
  return <>{children}</>;
};

const ProtectedSecretaryRoute = ({ children }: { children: React.ReactNode }) => {
  const { session, role, loading, mustChangePassword } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/login" />;
  if (role === "SUPERINTENDENT") return <Navigate to="/super" />;
  if (role === "ADMIN") return <Navigate to="/admin" />;
  if (role === "MANAGER") return <Navigate to="/manager" />;
  if (role !== "SECRETARY") return <Navigate to="/dashboard" />;
  if (mustChangePassword) return <Navigate to="/force-password-change" replace />;
  return <>{children}</>;
};

// Versão nova no ar: o Comandra é SPA e quem deixa a aba aberta fica na versão
// antiga até recarregar (caso "Pescar ainda 15", 10/10). A cada 5 min e ao voltar
// para a aba, compara o bundle do index.html servido com o desta página.
function AvisoVersaoNova() {
  useEffect(() => {
    const atual = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src
      .match(/index-[^/]+\.js/)?.[0];
    if (!atual) return; // dev server
    let avisado = false;
    const checar = async () => {
      if (avisado || document.visibilityState !== "visible") return;
      try {
        const html = await (await fetch("/", { cache: "no-store" })).text();
        const novo = html.match(/assets\/(index-[^"]+\.js)/)?.[1];
        if (novo && novo !== atual) {
          avisado = true;
          toast("Nova versão do Comandra no ar", {
            description: "Atualize para ver as últimas mudanças.",
            duration: Infinity,
            action: { label: "Atualizar", onClick: () => location.reload() },
          });
        }
      } catch { /* sem rede: tenta na próxima */ }
    };
    const t = setInterval(checar, 5 * 60_000);
    document.addEventListener("visibilitychange", checar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", checar); };
  }, []);
  return null;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <BrowserRouter>
          <EntrarComoBarra />
        <AuthProvider>
          <ThemeProvider>
          <AudioSyncOnLoad />
          <AvisoVersaoNova />
          <PedidosLiberacaoBarra />
          <Toaster />
          <Sonner />
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/login" element={<Login />} />
            {/* Painel do corretor: o CorretorPainel (fiel ao mockup) é o principal.
                O Atender antigo fica em /atender como rollback rápido. */}
            {/* 30/10: painel novo do corretor (Hoje · Clientes · Pescar · Disparar · Eu). O anterior fica em /painel-completo. */}
            {/* 26/12: /dashboard abre a Mesa do corretor quando system_settings.painel_corretor_versao = "mesa" (PainelEscolha).
                /mesa = sempre a nova; /painel-antigo = sempre a anterior. */}
            <Route path="/dashboard" element={<ProtectedBrokerRoute><PainelEscolha /></ProtectedBrokerRoute>} />
            <Route path="/painel" element={<ProtectedBrokerRoute><PainelEscolha /></ProtectedBrokerRoute>} />
            <Route path="/mesa" element={<ProtectedBrokerRoute><MesaCorretor /></ProtectedBrokerRoute>} />
            <Route path="/painel-antigo" element={<ProtectedBrokerRoute><PainelCorretor /></ProtectedBrokerRoute>} />
            <Route path="/painel-completo" element={<ProtectedBrokerRoute><CorretorPainel /></ProtectedBrokerRoute>} />
            <Route path="/l/:codigo" element={<LinkLead />} />
            <Route path="/aviso" element={<AvisoPush />} />
            <Route path="/atender" element={<ProtectedBrokerRoute><Atender /></ProtectedBrokerRoute>} />
            <Route path="/discar" element={<ProtectedDiscarRoute><Discar /></ProtectedDiscarRoute>} />
            <Route path="/dashboard-classico" element={<ProtectedBrokerRoute><DashboardFoco /></ProtectedBrokerRoute>} />
            <Route path="/dashboard-wolf" element={<ProtectedBrokerRoute><DashboardWolf /></ProtectedBrokerRoute>} />
            {/* /manager = v2 completo + console Jarvis no topo (escolha do gerente). /manager-v3 = experimento overview. /manager-v1 = antigo. */}
            {/* O painel do gerente agora é o v10. O v2 fica em /manager-v2 como
                volta rápida — trocar estas duas linhas reverte. */}
            {/* base de clientes baixada do app da Cury — impressão; a página só abre para o admin */}
            <Route path="/admin/lista-cury" element={<ListaCury />} />
            <Route path="/diretor" element={<ProtectedDiretorRoute><Boundary><Diretoria /></Boundary></ProtectedDiretorRoute>} />
            <Route path="/super" element={<ProtectedSuperRoute><Boundary><Superintendente /></Boundary></ProtectedSuperRoute>} />
            <Route path="/manager" element={<ProtectedManagerRoute><Boundary><ManagerV10 /></Boundary></ProtectedManagerRoute>} />
            <Route path="/integracoes" element={<ProtectedManagerRoute><IntegracaoGerente /></ProtectedManagerRoute>} />
            <Route path="/manager-v1" element={<ProtectedManagerRoute><ManagerDashboard /></ProtectedManagerRoute>} />
            <Route path="/manager-v3" element={<ProtectedManagerRoute><ManagerV3 /></ProtectedManagerRoute>} />
            {/* v10 em construção — o /manager de produção segue intocado. */}
            <Route path="/manager-v10" element={<ProtectedManagerRoute><Boundary><ManagerV10 /></Boundary></ProtectedManagerRoute>} />
            {/* 14/11: Central de Leads & Performance (mockup V5). A de 6 abas fica em /manager/leads-nova; a antiga em /manager/leads-antiga */}
            <Route path="/manager/leads" element={<ProtectedManagerRoute><LeadsCentral /></ProtectedManagerRoute>} />
            {/* 15/11: Cockpit Geral de Comando (mockup aprovado). Rota própria p/ ver no ar sem derrubar a HojeGerente da aba Tempo real. */}
            <Route path="/manager/cockpit" element={<ProtectedManagerRoute><CockpitGeral /></ProtectedManagerRoute>} />
            {/* 15/11: Tropa & Plantão Integrado — Modo Plantão (fase 1). Rota própria p/ ver sem mexer na Tropa atual. */}
            <Route path="/manager/tropa" element={<ProtectedManagerRoute><TropaV4 /></ProtectedManagerRoute>} />
            <Route path="/manager/leads-nova" element={<ProtectedManagerRoute><LeadsNova /></ProtectedManagerRoute>} />
            <Route path="/manager/leads-antiga" element={<ProtectedManagerRoute><LeadsV10 /></ProtectedManagerRoute>} />
            <Route path="/manager/pastas" element={<ProtectedManagerRoute><PastasV10 /></ProtectedManagerRoute>} />
            <Route path="/manager/config" element={<ProtectedManagerRoute><ConfiguracoesGerente /></ProtectedManagerRoute>} />
            <Route path="/manager/discador" element={<ProtectedManagerRoute><DiscadorGestor /></ProtectedManagerRoute>} />
            <Route path="/manager/regua" element={<Navigate to="/manager/config?secao=avisos" replace />} />
            <Route path="/manager/anuncios" element={<ProtectedManagerRoute><AnunciosGerente /></ProtectedManagerRoute>} />
            <Route path="/manager/whatsapp" element={<ProtectedManagerRoute><DispararV10 /></ProtectedManagerRoute>} />
            <Route path="/manager/estrategia" element={<ProtectedManagerRoute><EstrategiaV10 /></ProtectedManagerRoute>} />
            <Route path="/manager/plantao" element={<ProtectedManagerRoute><PlantaoV10 /></ProtectedManagerRoute>} />
            <Route path="/manager/coach" element={<ProtectedManagerRoute><CoachIndex /></ProtectedManagerRoute>} />
            <Route path="/manager/coach/:brokerId" element={<ProtectedManagerRoute><CoachBroker /></ProtectedManagerRoute>} />
            <Route path="/manager/campanha" element={<ProtectedManagerRoute><CampanhaIndex /></ProtectedManagerRoute>} />
            <Route path="/manager/campanha/nova" element={<ProtectedManagerRoute><CampanhaNova /></ProtectedManagerRoute>} />
            <Route path="/manager/campanha/:id" element={<ProtectedManagerRoute><CampanhaDetalhe /></ProtectedManagerRoute>} />
            <Route path="/manager/liga" element={<ProtectedManagerRoute><LigaPage /></ProtectedManagerRoute>} />
            <Route path="/manager/analise" element={<ProtectedManagerRoute><AnalisePage /></ProtectedManagerRoute>} />
            <Route path="/manager/pool" element={<ProtectedManagerRoute><PoolPage /></ProtectedManagerRoute>} />
            {/* /manager-v2 = cockpit v2 (rollback rápido). Demais aliases legados redirecionam. */}
            <Route path="/manager-v2" element={<ProtectedManagerRoute><ManagerV2 /></ProtectedManagerRoute>} />
            <Route path="/manager-v2/coach" element={<Navigate to="/manager/coach" replace />} />
            <Route path="/manager-v2/liga" element={<Navigate to="/manager/liga" replace />} />
            <Route path="/manager-v2/campanha" element={<Navigate to="/manager/campanha" replace />} />
            <Route path="/manager-v2/analise" element={<Navigate to="/manager/analise" replace />} />
            <Route path="/admin" element={<ProtectedAdminRoute><Admin /></ProtectedAdminRoute>} />
            <Route path="/command-center" element={<ProtectedAdminRoute><CommandCenter /></ProtectedAdminRoute>} />
            <Route path="/user-management" element={<ProtectedAdminRoute><UserManagement /></ProtectedAdminRoute>} />
            <Route path="/atribuir-chips" element={<ProtectedAdminRoute><AtribuirChips /></ProtectedAdminRoute>} />
            <Route path="/cold-pool" element={<ProtectedAdminRoute><ColdPool /></ProtectedAdminRoute>} />
            <Route path="/admin/replicacao" element={<ProtectedAdminRoute><Replicacao /></ProtectedAdminRoute>} />
            <Route path="/admin/ouro-ana" element={<ProtectedAdminRoute><OuroAna /></ProtectedAdminRoute>} />
            <Route path="/secretaria" element={<ProtectedSecretaryRoute><Secretaria /></ProtectedSecretaryRoute>} />
            {/* 08/11: /bootstrap-admin e /profile-debug saíram (chamavam create-admin/set-admin-role sem login) */}
            <Route path="/force-password-change" element={<ForcePasswordChange />} />
            <Route path="/mockup-gerente" element={<MockupGerente />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </ThemeProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;