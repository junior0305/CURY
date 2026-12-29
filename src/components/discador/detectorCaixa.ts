// Detector de caixa postal (29/12) — roda no navegador, de graça, sem IA paga.
// Ouve o áudio que já chega do outro lado e aplica a regra das centrais telefônicas:
//   pessoa  = fala curta ("Alô?", até ~1,8 s) e fica em silêncio esperando;
//   máquina = fala seguida por 2,6 s ou mais ("sua chamada está sendo encaminhada…") ou toca o bip.
// Tom puro (sinal de chamada 425 Hz, bip) não conta como voz.
// FASE 1 = MODO SILENCIOSO: só observa e grava o palpite em discador_amd para medir o acerto.

export type PalpiteCaixa = "humano" | "maquina" | "indefinido" | "sem_voz" | "sem_audio";
export type ResultadoCaixa = { palpite: PalpiteCaixa; ms: number | null; voz_ms: number; detalhe: Record<string, unknown> };

let ctxGlobal: AudioContext | null = null;
function ctx(): AudioContext | null {
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    if (!ctxGlobal || ctxGlobal.state === "closed") ctxGlobal = new AC();
    if (ctxGlobal!.state === "suspended") ctxGlobal!.resume().catch(() => {});
    return ctxGlobal;
  } catch { return null; }
}

const QUADRO = 50;          // ms por leitura
const JUNTA = 400;          // pausa menor que isso não quebra a fala
const FALA_MAQUINA = 2600;  // fala seguida a partir daqui = máquina
const FALA_PESSOA = 1800;   // fala que acaba antes disso…
const SILENCIO_PESSOA = 900; // …seguida deste silêncio = pessoa
const ESPERA_MAX = 30000;   // sem decidir em 30 s = indefinido

/** Começa a ouvir. Devolve `parar()`, que encerra e entrega o último resultado. */
export function ouvirCaixa(audioEl: HTMLAudioElement | null): { parar: () => ResultadoCaixa; resultado: () => ResultadoCaixa | null } {
  const inicio = performance.now();
  let fim: ResultadoCaixa | null = null;
  let timer: number | null = null;
  let fonte: MediaStreamAudioSourceNode | null = null;
  let an: AnalyserNode | null = null;
  let piso = -60;                 // ruído de fundo (dB), se ajusta sozinho
  let primeiraVoz: number | null = null;
  let segIni: number | null = null, segUlt: number | null = null, maiorSeg = 0;
  let tomIni: number | null = null;
  let quadros = 0, quadrosVoz = 0, quadrosTom = 0;
  const segs: number[] = [];

  const decidir = (p: PalpiteCaixa, extra: Record<string, unknown> = {}) => {
    if (fim) return;
    const agora = performance.now();
    fim = { palpite: p, ms: primeiraVoz != null ? Math.round(agora - primeiraVoz) : null, voz_ms: Math.round(maiorSeg),
      detalhe: { segs: segs.slice(0, 12), quadros, quadrosVoz, quadrosTom, piso: Math.round(piso), total_ms: Math.round(agora - inicio), ...extra } };
    if (timer) { clearInterval(timer); timer = null; }
    try { fonte?.disconnect(); } catch { /* */ }
  };

  const ligar = (): boolean => {
    const stream = audioEl?.srcObject as MediaStream | null;
    if (!stream || !stream.getAudioTracks().length) return false;
    const c = ctx(); if (!c) { decidir("sem_audio", { motivo: "sem AudioContext" }); return true; }
    try {
      fonte = c.createMediaStreamSource(stream);
      an = c.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.2;
      fonte.connect(an);   // não liga no alto-falante: o <audio> continua tocando normal
    } catch (e: any) { decidir("sem_audio", { motivo: String(e?.message || e) }); }
    return true;
  };

  const tempo = new Float32Array(new ArrayBuffer(2048 * 4));
  let freq: Float32Array<ArrayBuffer> | null = null;

  const ler = () => {
    const agora = performance.now();
    if (!an) { if (!ligar() && agora - inicio > ESPERA_MAX) decidir("sem_audio", { motivo: "sem áudio do outro lado" }); return; }
    if (!freq) freq = new Float32Array(new ArrayBuffer(an.frequencyBinCount * 4));
    an.getFloatTimeDomainData(tempo);
    let s = 0; for (let i = 0; i < tempo.length; i++) s += tempo[i] * tempo[i];
    const db = 10 * Math.log10(s / tempo.length + 1e-12);
    an.getFloatFrequencyData(freq);
    // quanto da energia (300–3400 Hz) está num pico só → tom puro
    const hz = (an.context.sampleRate / 2) / freq.length;
    const a = Math.floor(300 / hz), b = Math.min(freq.length - 1, Math.ceil(3400 / hz));
    let tot = 0, pico = 0, picoI = a;
    for (let i = a; i <= b; i++) { const p = Math.pow(10, freq[i] / 10); tot += p; if (p > pico) { pico = p; picoI = i; } }
    let perto = 0; for (let i = Math.max(a, picoI - 2); i <= Math.min(b, picoI + 2); i++) perto += Math.pow(10, freq[i] / 10);
    const tonal = tot > 0 ? perto / tot : 0;
    const picoHz = picoI * hz;

    quadros++;
    if (db < piso + 3) piso = piso * 0.9 + db * 0.1; else piso = Math.min(-35, piso + 0.02);
    const som = db > Math.max(-52, piso + 12);
    const tom = som && tonal > 0.55;
    const voz = som && !tom;

    if (tom) {
      quadrosTom++;
      if (tomIni == null) tomIni = agora;
      // bip depois de alguém já ter falado = gravação de caixa postal
      if (primeiraVoz != null && picoHz > 700 && agora - tomIni >= 250) { decidir("maquina", { motivo: "bip", bip_hz: Math.round(picoHz) }); return; }
    } else tomIni = null;

    if (voz) {
      quadrosVoz++;
      if (primeiraVoz == null) primeiraVoz = agora;
      if (segIni == null || (segUlt != null && agora - segUlt > JUNTA)) {
        if (segIni != null && segUlt != null) segs.push(Math.round(segUlt - segIni));
        segIni = agora;
      }
      segUlt = agora;
      const len = agora - segIni;
      if (len > maiorSeg) maiorSeg = len;
      if (len >= FALA_MAQUINA) { decidir("maquina", { motivo: "fala longa" }); return; }
    } else if (segIni != null && segUlt != null && agora - segUlt >= SILENCIO_PESSOA) {
      const len = segUlt - segIni;
      if (len <= FALA_PESSOA && segs.length === 0) { segs.push(Math.round(len)); decidir("humano", { motivo: "fala curta + silêncio" }); return; }
      segs.push(Math.round(len)); segIni = null; segUlt = null;
    }

    if (agora - inicio > ESPERA_MAX) decidir("indefinido", { motivo: "passou de 30 s" });
  };

  try { timer = window.setInterval(ler, QUADRO); } catch { decidir("sem_audio", { motivo: "timer" }); }

  return {
    resultado: () => fim,
    parar: () => { if (!fim) decidir(primeiraVoz == null ? "sem_voz" : "indefinido", { motivo: primeiraVoz == null ? "nenhuma voz ouvida" : "ligação acabou antes de decidir" }); return fim!; },
  };
}
