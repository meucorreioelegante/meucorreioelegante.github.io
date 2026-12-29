// Estimativa de idade pelo rosto. Roda inteira no aparelho: nenhum quadro da câmera é guardado ou enviado.
// Modelo age_gender do face-api (MIT). Erro médio informado pelos autores: 4,54 anos. Por isso a linha de corte é 25, e não 18.
import * as F from '@vladmandic/face-api/dist/face-api.esm.js'
export const CUT = 25, NEED = 8
const wait = ms => new Promise(r => setTimeout(r, ms)), median = L => [...L].sort((a, b) => a - b)[L.length >> 1]
let ready
export const load = base => ready ??= Promise.all([F.nets.tinyFaceDetector, F.nets.faceLandmark68TinyNet, F.nets.ageGenderNet].map(n => n.loadFromUri(base))).catch(e => { ready = null; throw e })
// 0 = de frente; o sinal diz o lado; perto de 0,3 = bem de lado
export const turn = pts => { const a = pts[0].x, b = pts[16].x; return (pts[30].x - a) / ((b - a) || 1) - .5 }
// step(texto) mostra a instrução. Devolve 'ok', 'nao' (parece ter menos de 25) ou 'falhou' (não deu para ver direito).
export async function check(video, step, alive) {
  const opt = new F.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: .4 }), front = [], pose = [], end = Date.now() + 45000; let stage = 0, back = 0, side = 0
  while (alive() && Date.now() < end) {
    const L = await F.detectAllFaces(video, opt).withFaceLandmarks(true).withAgeAndGender()
    if (L.length !== 1) { step(L.length ? 'Fique só você na imagem.' : 'Encaixe o rosto, com boa luz.'); await wait(150); continue }
    const f = L[0], t = turn(f.landmarks.positions), big = f.detection.box.width > video.videoWidth * .18
    if (!big) step('Chegue mais perto.')
    else if (stage === 0) { if (Math.abs(t) < .13) { front.push(f.age); pose.push(t) } step('Olhe para a câmera.'); if (front.length >= NEED) { if (median(front) < CUT) return 'nao'; stage = 1 } }
    else if (stage === 1) { step('Agora vire o rosto devagar para um lado.'); side = Math.abs(t - median(pose)) > .1 ? side + 1 : 0; if (side >= 2) stage = 2 }      // foto parada não passa daqui
    else { step('Volte a olhar para a câmera.'); if (Math.abs(t - median(pose)) < .06) { front.push(f.age); if (++back >= 4) return median(front) >= CUT && median(front.slice(-4)) >= CUT - 2 ? 'ok' : 'nao' } }
    await wait(60)
  }
  return 'falhou'
}
