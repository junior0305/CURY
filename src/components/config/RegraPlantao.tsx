/**
 * RegraPlantao — Configurar do gerente: como os leads da equipe são distribuídos no dia.
 * Reorganizado 30/11 (aprovado pelo Junior, mockup artifact RCUkxqJQ87V97QvC3EjS14):
 * perguntas simples em ordem — quantas roletas + horários · quando começa (hora/eu solto) ·
 * quem recebe primeiro · quem chega atrasado · até que hora · (2 roletas) como entra na tarde ·
 * extra: todos os anúncios numa roleta só. Motor: incoming-lead (represa manual abre→flui→fecha)
 * + roleta_equipe_toggle (fila única da equipe). Segurar/soltar na hora continua no cockpit.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, Clock4, Shuffle, Dices, Users, Hand, UserPlus, ArrowDownToLine,
  CheckCircle2, Sun, SunMoon, RotateCw, Sparkles, Layers } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import "@/styles/regra-plantao.css";

const H1 = ["09:00", "09:30", "10:00"];
const H2 = ["13:30", "14:00"];
const FECHA = ["19:00", "20:00", "21:00"];
const hr = (v: string) => v.replace(":00", "h").replace(":30", "h30");

export default function RegraPlantao({ como }: { como: string | null }) {
  const sb = supabase as any;
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["plantao-regra", como],
    queryFn: async () => { const { data } = await sb.rpc("plantao_config_ler", { p_como: como }); return (data || {}) as any; },
  });
  const pode = data?.pode !== false;

  const [roletas, setRoletas] = useState<"1" | "2">("1");
  const [hora1, setHora1] = useState("09:30");
  const [hora2, setHora2] = useState("14:00");
  const [start, setStart] = useState<"hora" | "eu">("hora");
  const [ordem, setOrdem] = useState<"chegada" | "sorteio">("chegada");
  const [atras, setAtras] = useState<"fim" | "aprovo">("fim");
  const [fecha, setFecha] = useState("21:00");
  const [tardeEntra, setTardeEntra] = useState<"mesmos" | "fim">("fim");
  const [juntar, setJuntar] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    setRoletas(data.tem_roleta2 ? "2" : "1");
    setHora1(data.roleta_abre || "09:30");
    setHora2(data.roleta2_abre || "14:00");
    setStart(data.liberacao === "manual" ? "eu" : "hora");
    setOrdem(data.roleta_modo === "sorteio" ? "sorteio" : "chegada");
    setAtras(data.exige_liberacao ? "aprovo" : "fim");
    setFecha(data.represa_inicio || "21:00");
    setTardeEntra(data.roleta2_entra === "mesmos" ? "mesmos" : "fim");
    setJuntar(!!data.roleta_unica);
  }, [data]);

  async function salvar() {
    setSaving(true);
    const { error } = await sb.rpc("plantao_config_salvar", {
      p_como: como, p_exige: atras === "aprovo", p_abre: hora1,
      p_modo: ordem === "sorteio" ? "sorteio" : "login",
      p_represa: true, p_represa_inicio: fecha,
      p_liberacao: start === "eu" ? "manual" : "auto",
      p_lib_roletas: "ambas", p_r2: roletas === "2", p_r2abre: hora2, p_r2entra: tardeEntra,
    });
    if (!error) await sb.rpc("roleta_equipe_toggle", { p_ligar: juntar, p_gerente: como });
    setSaving(false);
    if (error) {
      const m = String(error.message || "");
      toast.error(m.includes("entrar_como") ? "Saia do 'Entrar como' pra salvar." : m.includes("so_gerente") ? "Essa escolha é de cada gerente." : "Não consegui salvar.");
      return;
    }
    toast.success("Regra da equipe salva ✅"); refetch();
  }

  if (isLoading) return <div className="rp"><div className="rp-aviso">Carregando…</div></div>;
  if (!pode) return <div className="rp"><div className="rp-aviso">Essa configuração é <b>de cada gerente</b>, para a equipe dele. Selecione um gerente pra ajustar a regra de plantão dele.</div></div>;

  const custom1 = !H1.includes(hora1), custom2 = !H2.includes(hora2), customF = !FECHA.includes(fecha);

  const Opt = ({ g, v, cur, set, ic, t, d }: any) => (
    <button className={"rp-modo" + (cur === v ? " on" : "")} onClick={() => set(v)} type="button">
      <div className="rd" /><div className="mi">{ic}</div><b>{t}</b><span>{d}</span>
    </button>
  );

  // resumo em linguagem de gente
  const quando = start === "eu" ? "quando você soltar" : `às ${hr(hora1)}`;
  const ordemTxt = ordem === "sorteio" ? (start === "eu" ? "o sorteio acontece na hora que você solta" : "por sorteio") : "por ordem de chegada";
  const atrasTxt = atras === "aprovo" ? "quem chega atrasado só entra se você deixar" : "quem chega atrasado entra no fim sozinho";
  let resumo = `Os leads começam a cair ${quando}, ${ordemTxt}; ${atrasTxt}. Param às ${hr(fecha)} (depois ficam guardados).`;
  if (roletas === "2") resumo += ` À tarde abre a 2ª roleta às ${hr(hora2)} — ${tardeEntra === "mesmos" ? "os mesmos voltam sozinhos" : "cada um entra de novo no fim"}.`;
  if (juntar) resumo += " Lead de qualquer anúncio entra na mesma fila.";

  return (
    <div className="rp">
      {/* 1. quantas roletas + horarios */}
      <div className="rp-card">
        <div className="rp-ch"><div className="rp-ci"><Layers size={18} /></div><div className="rp-ct"><b>Quantas roletas no dia?</b><span>Um turno só, ou manhã e tarde. Já escolha os horários aqui.</span></div></div>
        <div className="rp-modos">
          <Opt g="roletas" v="1" cur={roletas} set={setRoletas} ic={<Sun size={17} />} t="1 roleta" d="o dia inteiro numa fila só" />
          <Opt g="roletas" v="2" cur={roletas} set={setRoletas} ic={<SunMoon size={17} />} t="2 roletas" d="uma de manhã, outra de tarde" />
        </div>
        <b style={{ fontSize: "13px", display: "block", margin: "16px 0 8px" }}>{roletas === "2" ? "1ª roleta (manhã) começa às" : "Começa às"}</b>
        <div className="rp-chips">
          {H1.map((h) => <button key={h} type="button" className={"rp-chip" + (hora1 === h ? " on" : "")} onClick={() => setHora1(h)}>{h}</button>)}
          <button type="button" className={"rp-chip" + (custom1 ? " on" : "")} onClick={() => setHora1(custom1 ? hora1 : "08:45")}><Clock4 size={13} /> Outro</button>
          {custom1 && <input type="time" value={hora1} onChange={(e) => setHora1(e.target.value || "08:45")} style={{ marginLeft: 6 }} />}
        </div>
        {roletas === "2" && (
          <>
            <b style={{ fontSize: "13px", display: "block", margin: "16px 0 8px" }}>2ª roleta (tarde) começa às</b>
            <div className="rp-chips">
              {H2.map((h) => <button key={h} type="button" className={"rp-chip" + (hora2 === h ? " on" : "")} onClick={() => setHora2(h)}>{h}</button>)}
              <button type="button" className={"rp-chip" + (custom2 ? " on" : "")} onClick={() => setHora2(custom2 ? hora2 : "15:00")}><Clock4 size={13} /> Outro</button>
              {custom2 && <input type="time" value={hora2} onChange={(e) => setHora2(e.target.value || "15:00")} style={{ marginLeft: 6 }} />}
            </div>
          </>
        )}
      </div>

      {/* 2. quando começa */}
      <div className="rp-card">
        <div className="rp-ch"><div className="rp-ci"><Clock size={18} /></div><div className="rp-ct"><b>Quando os leads começam a cair?</b><span>Quem dá o start: o relógio ou você. (A hora já é a do passo 1.)</span></div></div>
        <div className="rp-modos">
          <Opt g="start" v="hora" cur={start} set={setStart} ic={<Clock size={17} />} t="No horário da roleta" d="abre sozinho na hora marcada" />
          <Opt g="start" v="eu" cur={start} set={setStart} ic={<Hand size={17} />} t="Só quando eu soltar" d="até eu soltar, ninguém recebe" />
        </div>
        <div className="rp-sub">{start === "eu"
          ? <>A hora do passo 1 vira só <b>referência</b>: nada cai até você <b>soltar</b> (no botão do cockpit). Aí os próximos caem sozinhos na ordem.</>
          : <>Na hora marcada o sistema <b>abre e já distribui sozinho</b> pros corretores que estão na roleta.</>}</div>
      </div>

      {/* 3. quem recebe primeiro */}
      <div className="rp-card">
        <div className="rp-ch"><div className="rp-ci"><Shuffle size={18} /></div><div className="rp-ct"><b>Quem recebe primeiro?</b><span>A ordem em que os corretores pegam os leads.</span></div></div>
        <div className="rp-modos">
          <Opt g="ordem" v="chegada" cur={ordem} set={setOrdem} ic={<UserPlus size={17} />} t="Quem chegou primeiro" d="premia quem faz check-in cedo" />
          <Opt g="ordem" v="sorteio" cur={ordem} set={setOrdem} ic={<Dices size={17} />} t="Sorteio" d="todo mundo com a mesma chance" />
        </div>
        <div className="rp-sub">{start === "eu"
          ? (ordem === "sorteio" ? <>Como está em <b>“só quando eu soltar”</b>: o <b>sorteio só acontece na hora que você solta</b> — depois de aprovar o último corretor, não importa o horário.</>
            : <>A ordem de chegada vale, mas os leads <b>só caem quando você solta</b>.</>)
          : (ordem === "sorteio" ? <>O sorteio é feito <b>na hora que a roleta abre</b>, entre quem está presente.</>
            : <>Quem fez check-in mais cedo recebe primeiro.</>)}</div>
      </div>

      {/* 4. quem chega atrasado */}
      <div className="rp-card">
        <div className="rp-ch"><div className="rp-ci"><UserPlus size={18} /></div><div className="rp-ct"><b>Quem chega atrasado?</b><span>Quem faz check-in depois que a roleta já começou.</span></div></div>
        <div className="rp-modos">
          <Opt g="atras" v="fim" cur={atras} set={setAtras} ic={<ArrowDownToLine size={17} />} t="Entra sozinho, no fim da fila" d="sem furar quem já estava" />
          <Opt g="atras" v="aprovo" cur={atras} set={setAtras} ic={<CheckCircle2 size={17} />} t="Só se eu deixar entrar" d="eu aprovo, e aí vai pro fim" />
        </div>
      </div>

      {/* 5. ate que horas */}
      <div className="rp-card">
        <div className="rp-ch"><div className="rp-ci"><Clock4 size={18} /></div><div className="rp-ct"><b>Até que horas cai lead?</b><span>Depois dessa hora, os leads ficam guardados pro dia seguinte.</span></div></div>
        <div className="rp-chips">
          {FECHA.map((h) => <button key={h} type="button" className={"rp-chip" + (fecha === h ? " on" : "")} onClick={() => setFecha(h)}>{h === "19:00" ? "Para às 19h" : hr(h)}</button>)}
          <button type="button" className={"rp-chip" + (customF ? " on" : "")} onClick={() => setFecha(customF ? fecha : "18:00")}><Clock4 size={13} /> Outra</button>
          {customF && <input type="time" value={fecha} onChange={(e) => setFecha(e.target.value || "21:00")} style={{ marginLeft: 6 }} />}
        </div>
      </div>

      {/* 6. roleta da tarde: como entra */}
      {roletas === "2" && (
        <div className="rp-card">
          <div className="rp-ch"><div className="rp-ci"><RotateCw size={18} /></div><div className="rp-ct"><b>Na roleta da tarde, como entra?</b><span>O que acontece quando a 2ª roleta começa.</span></div></div>
          <div className="rp-modos">
            <Opt g="tardeEntra" v="mesmos" cur={tardeEntra} set={setTardeEntra} ic={<RotateCw size={17} />} t="Os mesmos da manhã voltam sozinhos" d="não precisa fazer nada" />
            <Opt g="tardeEntra" v="fim" cur={tardeEntra} set={setTardeEntra} ic={<ArrowDownToLine size={17} />} t="Entra de novo, no fim da fila" d="ordem nova à tarde" />
          </div>
        </div>
      )}

      {/* extra: anuncios na mesma roleta */}
      <div className="rp-card">
        <div className="rp-row">
          <div className="rp-ct" style={{ display: "flex", gap: 12, alignItems: "flex-start" }}><div className="rp-ci"><Layers size={18} /></div><div><b>Todos os anúncios na mesma roleta</b><span style={{ display: "block", fontSize: "12.5px", color: "var(--mut)", marginTop: 2, lineHeight: 1.5 }}>Lead de qualquer anúncio ou campanha cai na mesma fila, por ordem — ninguém recebe mais só porque veio de outro anúncio.</span></div></div>
          <div className={"rp-tg" + (juntar ? " on" : "")} onClick={() => setJuntar(!juntar)} />
        </div>
      </div>

      {/* resumo */}
      <div className="rp-resumo"><div className="rp-ri"><Sparkles size={20} /></div><div className="rp-rt"><b>Resumo</b><p>{resumo}</p></div></div>

      <div className="rp-salvar"><button className="rp-b1" onClick={salvar} disabled={saving}>{saving ? "Salvando…" : "Salvar regra da equipe"}</button></div>
      <p style={{ fontSize: "11.5px", color: "var(--mut)", marginTop: 10, lineHeight: 1.5, maxWidth: 720 }}>A regra vale pra <b>sua equipe</b>. Segurar/soltar os leads na hora continua no <b>botão do cockpit</b> — isto aqui é só a regra do dia a dia.</p>
    </div>
  );
}
