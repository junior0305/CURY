"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { toast } from "sonner";
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { COMPANIES, getSelectedCompanyId, ADMIN_SO_ADMIN } from '@/integrations/supabase/companies';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  role: string | null;
  loading: boolean;
  mustChangePassword: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Usuário já carregado. Evita remontar a app quando o supabase re-emite
  // SIGNED_IN/TOKEN_REFRESHED ao voltar o foco da aba (mesmo usuário).
  const loadedUidRef = useRef<string | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // helper to keep debug info on window for inspection
  const setAuthDebug = (payload: any) => {
    try {
      (window as any).__authDebug = {
        ...( (window as any).__authDebug || {} ),
        ...payload
      };
    } catch (e) {
      // ignore in non-browser env
    }
  };

  // Marca o "último acesso" real do usuário (abertura do app / login / refresh).
  // Fire-and-forget: nunca bloqueia nem quebra o fluxo de auth se a RPC falhar.
  const touchLastSeen = () => {
    // "Entrar como": o diretor vendo a tela de alguém não faz essa pessoa aparecer online (o banco também confere)
    try { if (localStorage.getItem("cmd_entrar_como")) return; } catch { /* segue */ }
    try {
      supabase.rpc('touch_last_seen').then(() => {}, () => {});
    } catch (e) {
      // ignore
    }
  };

  const fetchUserRole = async (userId: string, email?: string) => {
    try {
      console.log("[AuthProvider] fetchUserRole start", { userId, email });
      setAuthDebug({ lastFetchStartedAt: new Date().toISOString(), authId: userId, email });

      // First try to find profile row by auth user id
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        console.error("[AuthProvider] Error selecting profile by id:", error);
        throw error;
      }

      if (data && data.role) {
        console.log("[AuthProvider] Role found by id:", data.role);
        setRole(data.role);
        setMustChangePassword(!!data.must_change_password);
        setAuthDebug({ profileRow: data, role: data.role, resolvedBy: 'id' });
        // Trava a empresa para não-superintendentes:
        // Salva a empresa autenticada — o CompanySelector só muda para SUPERINTENDENT
        if (data.role !== 'SUPERINTENDENT') {
          const currentCompany = getSelectedCompanyId();
          localStorage.setItem('arena_company_locked', currentCompany);
          // Se por algum motivo o localStorage tiver uma empresa diferente da autenticada,
          // força de volta para a empresa correta e recarrega
          const supabaseUrl = (supabase as any).supabaseUrl as string ?? '';
          const detectedId = Object.keys(COMPANIES).find(id =>
            supabaseUrl.replace(/\/$/, '') === (COMPANIES as any)[id].url
          );
          if (detectedId && detectedId !== currentCompany) {
            console.log(`[AuthProvider] arena_company incorreto (${currentCompany}), corrigindo para ${detectedId}`);
            localStorage.setItem('arena_company', detectedId);
            window.location.reload();
          }
        }
        return;
      }

      if (email) {
        const { data: byEmail, error: errByEmail } = await supabase
          .from('profiles')
          .select('*')
          .eq('email', email)
          .maybeSingle();

        if (errByEmail) {
          console.error("[AuthProvider] Error selecting profile by email:", errByEmail);
          throw errByEmail;
        }

        if (byEmail) {
          console.log("[AuthProvider] Profile found by email (will upsert to auth id):", byEmail);
          const payload: any = {
            id: userId,
            first_name: byEmail.first_name || null,
            last_name: byEmail.last_name || null,
            email: email,
            phone: byEmail.phone || null,
            role: byEmail.role || 'BROKER',
            manager_id: byEmail.manager_id || null,
            team_id: byEmail.team_id || null,
            lead_assignment_enabled: byEmail.lead_assignment_enabled ?? false,
            updated_at: new Date().toISOString(),
          };

          const { error: upsertError } = await supabase
            .from('profiles')
            .upsert(payload, { onConflict: 'id' });

          if (upsertError) {
            console.error("[AuthProvider] Upsert profile error:", upsertError);
            setRole(byEmail.role || 'BROKER');
            setAuthDebug({ profileRow: byEmail, role: byEmail.role, resolvedBy: 'email-no-upsert' });
            return;
          }

          console.log("[AuthProvider] Upsert successful. Role set to:", payload.role);
          setRole(payload.role);
          setMustChangePassword(!!byEmail.must_change_password);
          setAuthDebug({ profileRow: payload, role: payload.role, resolvedBy: 'email-upsert' });
          return;
        }
      }

      console.log("[AuthProvider] No profile found for user; defaulting to BROKER");
      setRole('BROKER');
      setAuthDebug({ profileRow: null, role: 'BROKER', resolvedBy: 'default' });
    } catch (e) {
      console.error("[AuthProvider] Error fetching role:", e);
      setRole('BROKER');
      setAuthDebug({ error: (e as any)?.message ?? String(e), role: 'BROKER', resolvedBy: 'error' });
    } finally {
      setLoading(false);
      setAuthDebug({ lastFetchEndedAt: new Date().toISOString() });
    }
  };

  useEffect(() => {
    // Check initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setAuthDebug({ sessionId: session?.user?.id ?? null });

      if (session) {
        loadedUidRef.current = session.user.id;
        // Ensure we explicitly mark loading true while resolving role
        setLoading(true);
        fetchUserRole(session.user.id, session.user.email ?? undefined);
        touchLastSeen(); // registra atividade real ao abrir o app
      } else {
        setLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      console.log("[AuthProvider] onAuthStateChange:", event);
      setSession(session);
      setUser(session?.user ?? null);
      setAuthDebug({ lastAuthEvent: event, sessionId: session?.user?.id ?? null });

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        if (session) {
          // O supabase RE-EMITE SIGNED_IN/TOKEN_REFRESHED ao voltar o foco da aba.
          // Só mostra loading (que desmonta/remonta a app inteira e fazia o banner
          // "reconectar WhatsApp" piscar) quando o usuário REALMENTE muda — login novo.
          const sameUser = loadedUidRef.current === session.user.id;
          if (!sameUser) {
            loadedUidRef.current = session.user.id;
            setLoading(true);
          }
          // Revalida o role em background (sem remontar quando é o mesmo usuário).
          fetchUserRole(session.user.id, session.user.email ?? undefined);
          touchLastSeen();
        }
      } else if (event === 'USER_UPDATED') {
        // Atualização de dados do usuário (ex: troca de senha) — não mostra loading screen.
        // Apenas re-lê o profile para atualizar mustChangePassword sem travar a UI.
        if (session) {
          fetchUserRole(session.user.id, session.user.email ?? undefined);
        }
      } else if (event === 'SIGNED_OUT') {
        loadedUidRef.current = null;
        setRole(null);
        setUser(null);
        setMustChangePassword(false);
        localStorage.removeItem('arena_company_locked'); // libera troca de empresa no próximo login
        queryClient.clear(); // Limpa cache — impede que próximo usuário veja dados do anterior
        setLoading(false);
        setAuthDebug({ sessionId: null, role: null });
      }
    });

    const handleAuthError = (e: any) => {
      console.warn("[AuthProvider] supabase-auth-error event detected", e.detail);
      supabase.auth.signOut().then(() => {
        window.location.href = '/login';
      });
    };

    window.addEventListener('supabase-auth-error', handleAuthError);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('supabase-auth-error', handleAuthError);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Realtime: listen for changes on the current user's profiles row and keep role in sync.
  useEffect(() => {
    let profileChannel: any = null;
    if (session?.user?.id) {
      try {
        profileChannel = supabase
          .channel(`public:profiles:id=eq.${session.user.id}`)
          .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'profiles',
            filter: `id=eq.${session.user.id}`
          }, (payload: any) => {
            console.log("[AuthProvider] realtime profile payload:", payload);
            const newRole = payload.new?.role ?? payload.record?.role ?? null;
            if (newRole) {
              if (newRole !== role) {
                console.log(`[AuthProvider] role updated via realtime: ${newRole}`);
                setRole(newRole);
                setAuthDebug({ realtimeRoleUpdateAt: new Date().toISOString(), role: newRole });
              } else {
                // still update to be safe (keeps state consistent)
                setRole(newRole);
              }
            }
          })
          .subscribe();
      } catch (err) {
        console.warn("[AuthProvider] realtime subscription failed:", err);
      }
    }

    return () => {
      try {
        if (profileChannel) {
          supabase.removeChannel(profileChannel);
        }
      } catch (e) {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  // 10/11: desligado com o app aberto sai em até 1 minuto (o login já é bloqueado e as sessões apagadas no servidor,
  // mas o token que está no aparelho vale até expirar). Não age dentro de "Entrar como".
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;
    let parado = false;
    const conferir = async () => {
      if (parado || localStorage.getItem("cmd_sessao_original")) return;
      const { data, error } = await supabase.from("profiles").select("is_active").eq("id", uid).maybeSingle();
      if (!error && data && (data as any).is_active === false) {
        parado = true;
        toast.error("Seu acesso ao Comandra foi encerrado. Fale com seu gestor.");
        await supabase.auth.signOut().catch(() => {});
        window.location.href = "/login";
      }
    };
    const t = setInterval(conferir, 60_000);
    window.addEventListener("focus", conferir);
    return () => { parado = true; clearInterval(t); window.removeEventListener("focus", conferir); };
  }, [session?.user?.id]);

  // Redirect based on role changes to ensure the UI navigates to the correct area
  useEffect(() => {
    if (!loading && session && role) {
      const path = window.location.pathname;
      // Não tira da tela quem AINDA precisa trocar a senha. Trocou (flag limpa) → segue para a tela do papel
      // (07/11: o "return" valia sempre e a pessoa ficava parada na troca de senha depois de trocar).
      if (path === '/force-password-change' && mustChangePassword) return;
      try {
        if (role === 'SUPERINTENDENT' || role === 'DIRECTOR') {
          // Super/Diretor: painel de HIERARQUIA (/super, estilo gerente, com drill
          // nos gerentes via /manager?manager=<id>). NÃO caem mais no /admin cru.
          // Mantêm acesso às telas de admin (cadastro, filas...) quando precisarem.
          const SUP_ALLOWED_PREFIXES = ['/super', '/manager', ...(ADMIN_SO_ADMIN ? [] : ['/admin']), ...(role === 'DIRECTOR' ? ['/diretor'] : [])];
          const SUP_ALLOWED_EXACT = ADMIN_SO_ADMIN ? ['/integracoes', '/discar'] : ['/command-center', '/user-management', '/atribuir-chips', '/cold-pool', '/integracoes', '/discar'];
          const isAllowed =
            SUP_ALLOWED_PREFIXES.some((p) => path === p || path.startsWith(p + '/')) ||
            SUP_ALLOWED_EXACT.includes(path);
          if (!isAllowed) {
            // diretor cai na tela dele (/diretor); super no consolidado (/super)
            navigate(role === 'DIRECTOR' ? '/diretor' : '/super', { replace: true });
          }
        } else if (role === 'ADMIN') {
          // Whitelist: rotas admin + telas de gestão (cold-pool, atribuir-chips, etc).
          // /super e /manager: o admin abre a tela do diretor (age como o perfil DIRECTOR).
          const ADMIN_ALLOWED_PREFIXES = ['/admin', '/super', '/manager', '/diretor'];
          const ADMIN_ALLOWED_EXACT = [
            '/command-center',
            '/user-management',
            '/atribuir-chips',
            '/cold-pool',
            '/integracoes',
            '/discar',
          ];
          const isAllowed =
            ADMIN_ALLOWED_PREFIXES.some((p) => path === p || path.startsWith(p + '/')) ||
            ADMIN_ALLOWED_EXACT.includes(path);
          if (!isAllowed) {
            navigate('/admin', { replace: true });
          }
        } else if (role === 'MANAGER') {
          // Whitelist: /manager (v1) + tudo dentro de /manager (v2 + subtelas)
          // /integracoes: o gerente conecta a Página do Facebook (a Meta testa o app por aqui)
          if (path !== '/manager' && !path.startsWith('/manager') && path !== '/integracoes' && path !== '/discar') {
            navigate('/manager', { replace: true });
          }
        } else {
          // BROKER e outros -> dashboard. Whitelist das telas do corretor
          // (inclui /painel, o novo painel, senão a sessão joga de volta pro /dashboard).
          const BROKER_ALLOWED = ['/dashboard', '/dashboard-wolf', '/dashboard-classico', '/atender', '/painel', '/discar', '/mesa', '/painel-antigo', '/painel-completo'];
          if (!BROKER_ALLOWED.includes(path)) {
            navigate('/dashboard', { replace: true });
          }
        }
      } catch (e) {
        console.warn("[AuthProvider] navigate failed:", e);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, loading, session, mustChangePassword]); // mustChangePassword nas deps garante navegação quando a flag é limpa

  const signOut = async () => {
    setLoading(true);
    queryClient.clear(); // Limpa cache antes de sair — garante que próximo usuário começa do zero
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setRole(null);
    setLoading(false);
    setAuthDebug({ sessionId: null, role: null });
    navigate('/login', { replace: true });
  };

  // Keep window debug updated whenever role/session change
  useEffect(() => {
    setAuthDebug({
      sessionId: session?.user?.id ?? null,
      role,
      userEmail: user?.email ?? null,
      lastUpdated: new Date().toISOString()
    });
  }, [session, role, user]);

  return (
    <AuthContext.Provider value={{ session, user, role, loading, mustChangePassword, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};