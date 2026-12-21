// Code-made document pages for samples and the hero. Real typeset words, paper fibre,
// and a scanner look for scans. Every sample is labelled as a sample in the UI.
import { paperCanvas } from '../three/paper'

type G = CanvasRenderingContext2D
const SERIF = 'Georgia, "Times New Roman", serif'
const SANS = '"Helvetica Neue", Arial, sans-serif'
const INK = '#1f1d1c'

function rnd(seed: number) { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280) }

/** Left-aligned paragraph; returns the y after it. */
function para(g: G, text: string, x: number, y: number, max: number, lh: number) {
  let line = ''
  for (const w of text.split(' ')) {
    const t = line ? `${line} ${w}` : w
    if (g.measureText(t).width > max && line) { g.fillText(line, x, y); y += lh; line = w } else line = t
  }
  if (line) { g.fillText(line, x, y); y += lh }
  return y
}
function rule(g: G, x: number, y: number, w: number, a = 0.5) { g.fillStyle = `rgba(30,28,26,${a})`; g.fillRect(x, y, w, 1.6) }
function signature(g: G, x: number, y: number, seed: number) {
  const r = rnd(seed)
  g.save(); g.strokeStyle = 'rgba(22,36,92,.85)'; g.lineWidth = 2.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y)
  let cx = x
  for (let i = 0; i < 7; i++) { const nx = cx + 22 + r() * 26; g.bezierCurveTo(cx + 8, y - 30 - r() * 22, nx - 10, y + 18 + r() * 10, nx, y - 4 + r() * 8); cx = nx }
  g.stroke(); g.restore()
}

type Draw = (g: G, W: number, H: number, r: () => number) => void

const lease: Draw = (g, W) => {
  g.fillStyle = INK; g.textAlign = 'center'; g.font = `700 34px ${SERIF}`
  g.fillText('RESIDENTIAL LEASE AGREEMENT', W / 2, 130)
  g.textAlign = 'left'; g.font = `22px ${SERIF}`
  let y = 200
  y = para(g, 'This Lease Agreement is made on the first day of March between the Landlord and the Tenant named below, for the premises described in Section 2, on the terms that follow.', 96, y, W - 192, 34) + 18
  const clauses = [
    ['1. Term.', 'The lease begins on March 1 and ends on the last day of February of the following year, unless both parties renew it in writing.'],
    ['2. Premises.', 'Apartment 4B, together with one parking space and shared use of the laundry room on the ground floor.'],
    ['3. Rent.', 'The Tenant agrees to pay the monthly rent on or before the first day of each month, by bank transfer to the account the Landlord names.'],
    ['4. Deposit.', 'A security deposit equal to one month of rent is due on signing. It is returned within thirty days of the end of the term, less any agreed repairs.'],
    ['5. Repairs.', 'The Tenant reports any damage promptly. The Landlord is responsible for structural repairs and for the appliances supplied with the premises.'],
    ['6. Notices.', 'Notices are given in writing to the addresses below, and take effect on the day they are received.'],
  ]
  for (const [h, t] of clauses) {
    g.font = `700 22px ${SERIF}`; g.fillText(h, 96, y); const hw = g.measureText(h + ' ').width
    g.font = `22px ${SERIF}`
    const words = t.split(' '); let first = ''
    while (words.length && g.measureText(first + ' ' + words[0]).width < W - 192 - hw) first += (first ? ' ' : '') + words.shift()
    g.fillText(first, 96 + hw, y); y = para(g, words.join(' '), 96, y + 34, W - 192, 34) + 16
  }
  y += 40
  for (const who of ['Landlord', 'Tenant']) {
    rule(g, 96, y, 360); rule(g, 560, y, 220)
    g.font = `18px ${SERIF}`; g.fillStyle = INK; g.fillText(who, 96, y + 28); g.fillText('Date', 560, y + 28)
    signature(g, 120, y - 14, who.length * 7); y += 110
  }
  g.font = `17px ${SERIF}`; g.textAlign = 'center'; g.fillText('Page 1 of 6', W / 2, 1360); g.textAlign = 'left'
}

const offer: Draw = (g, W) => {
  g.fillStyle = INK; g.font = `700 30px ${SANS}`; g.fillText('Northwind Studio', 96, 120)
  g.font = `18px ${SANS}`; g.fillStyle = '#6a6560'; g.fillText('14 Harbour Street, Floor 3', 96, 150)
  rule(g, 96, 180, W - 192, 0.25)
  g.fillStyle = INK; g.font = `20px ${SANS}`; g.fillText('2 December', 96, 240)
  g.font = `700 30px ${SANS}`; g.fillText('Internship offer', 96, 310)
  g.font = `21px ${SANS}`
  let y = 370
  y = para(g, 'Dear Alex,', 96, y, W - 192, 34) + 12
  y = para(g, 'We are pleased to offer you a place on our design internship, starting on 12 January and running for twelve weeks. You will join the product team and work with a mentor on live projects.', 96, y, W - 192, 34) + 14
  y = para(g, 'The internship is paid monthly. Working hours are Monday to Friday, with two days a week in the studio. Equipment is provided on your first day.', 96, y, W - 192, 34) + 14
  y = para(g, 'To accept, please sign and return this letter by 16 December. If you have any questions, reply to this letter or call the studio.', 96, y, W - 192, 34) + 30
  y = para(g, 'Kind regards,', 96, y, W - 192, 34) + 30
  signature(g, 100, y + 10, 4)
  g.font = `21px ${SANS}`; g.fillText('Maya Okafor, Head of Design', 96, y + 70)
  rule(g, 96, y + 180, 380); g.font = `17px ${SANS}`; g.fillStyle = '#6a6560'; g.fillText('Accepted by', 96, y + 208)
}

const notes: Draw = (g, W, _H, r) => {
  g.fillStyle = INK; g.font = `700 32px ${SANS}`; g.fillText('Week 3: Heat and work', 96, 130)
  g.font = `18px ${SANS}`; g.fillStyle = '#6a6560'; g.fillText('Physics 201, lecture notes', 96, 162)
  g.fillStyle = INK; g.font = `21px ${SANS}`
  let y = 230
  const items = ['Heat moves from hotter to colder bodies until both reach the same temperature.', 'Work done by a gas equals pressure times the change in volume, at constant pressure.', 'The first law: the change in internal energy is heat added minus work done.', 'An isothermal process keeps temperature fixed; an adiabatic one exchanges no heat.']
  for (const t of items) { g.fillText('•', 100, y); y = para(g, t, 126, y, W - 222, 32) + 12 }
  g.font = `italic 26px ${SERIF}`; g.fillText('ΔU = Q − W', 300, y + 40); y += 100
  // a p–V diagram
  g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(150, y); g.lineTo(150, y + 300); g.lineTo(620, y + 300); g.stroke()
  g.beginPath(); g.moveTo(190, y + 30); g.bezierCurveTo(260, y + 200, 420, y + 250, 580, y + 270); g.stroke()
  g.fillStyle = INK; g.font = `18px ${SANS}`; g.fillText('p', 122, y + 14); g.fillText('V', 630, y + 306)
  g.fillStyle = 'rgba(31,29,28,.08)'; g.beginPath(); g.moveTo(190, y + 30); g.bezierCurveTo(260, y + 200, 420, y + 250, 580, y + 270); g.lineTo(580, y + 300); g.lineTo(190, y + 300); g.fill()
  y += 360; g.fillStyle = INK; g.font = `21px ${SANS}`
  y = para(g, 'The shaded area under the curve is the work done by the gas as it expands. Compare it with the adiabatic curve, which falls faster.', 96, y, W - 192, 32)
  void r
}

const idPage: Draw = (g, W) => {
  g.fillStyle = INK; g.font = `700 26px ${SANS}`; g.fillText('Identity page', 96, 120)
  g.save(); g.translate(96, 170)
  g.fillStyle = '#ece8df'; g.fillRect(0, 0, W - 192, 470); g.strokeStyle = 'rgba(30,28,26,.25)'; g.strokeRect(0, 0, W - 192, 470)
  const ph = g.createLinearGradient(0, 40, 0, 400); ph.addColorStop(0, '#b9b4ab'); ph.addColorStop(1, '#8f8a82')
  g.fillStyle = ph; g.fillRect(36, 40, 230, 300)
  g.fillStyle = '#6e6962'; g.beginPath(); g.arc(151, 150, 56, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(151, 330, 110, 100, 0, Math.PI, 0); g.fill()
  const rows = [['Surname', 'RIVERA'], ['Given names', 'ALEX JORDAN'], ['Date of birth', '14 MAY 2003'], ['Date of issue', '02 FEB 2024'], ['Date of expiry', '01 FEB 2034']]
  rows.forEach(([k, v], i) => { g.fillStyle = '#6a6560'; g.font = `15px ${SANS}`; g.fillText(k, 300, 60 + i * 62); g.fillStyle = INK; g.font = `700 22px ${SANS}`; g.fillText(v, 300, 86 + i * 62) })
  g.font = `20px "Courier New", monospace`; g.fillStyle = INK
  g.fillText('P<RIVERA<<ALEX<JORDAN<<<<<<<<<<<<<<<<<<', 36, 400); g.fillText('X0000000<0XXX0305141<3402012<<<<<<<<<<<', 36, 430)
  g.restore()
  g.font = `18px ${SANS}`; g.fillStyle = '#6a6560'; g.fillText('Copy for an application. Sample with made-up details.', 96, 700)
}

const bill: Draw = (g, W) => {
  g.fillStyle = INK; g.font = `700 28px ${SANS}`; g.fillText('City Water and Power', 96, 120)
  g.font = `18px ${SANS}`; g.fillStyle = '#6a6560'; g.fillText('Statement for November', 96, 150)
  g.fillStyle = INK; g.font = `20px ${SANS}`
  ;['Alex Rivera', 'Apartment 4B, 22 Elm Road', 'Account 4417 2290'].forEach((t, i) => g.fillText(t, 96, 230 + i * 30))
  let y = 380; rule(g, 96, y, W - 192, 0.4); y += 40
  const rows = [['Water, 11.2 m³', '18.40'], ['Electricity, 214 kWh', '46.10'], ['Service charge', '6.00'], ['Total due by 20 December', '70.50']]
  rows.forEach(([a, b], i) => { g.font = `${i === 3 ? 700 : 400} 21px ${SANS}`; g.fillText(a, 96, y); g.textAlign = 'right'; g.fillText(b, W - 96, y); g.textAlign = 'left'; y += 46; if (i === 2) { rule(g, 96, y - 26, W - 192, 0.25); y += 8 } })
}

const transcript: Draw = (g, W) => {
  g.fillStyle = INK; g.font = `700 28px ${SERIF}`; g.textAlign = 'center'; g.fillText('Academic transcript', W / 2, 130); g.textAlign = 'left'
  g.font = `19px ${SERIF}`; g.fillText('Student: Alex Rivera', 96, 200); g.fillText('Programme: BSc Design', 96, 230)
  let y = 300; rule(g, 96, y - 26, W - 192, 0.5)
  const rows = [['Course', 'Credits', 'Grade'], ['Visual communication', '6', 'A'], ['Typography I', '6', 'A−'], ['Interaction design', '6', 'B+'], ['History of design', '4', 'A'], ['Research methods', '4', 'B'], ['Studio project', '10', 'A']]
  rows.forEach((r, i) => { g.font = `${i ? 400 : 700} 20px ${SERIF}`; g.fillText(r[0], 96, y); g.fillText(r[1], 560, y); g.fillText(r[2], 690, y); y += 44; if (!i) rule(g, 96, y - 30, W - 192, 0.3) })
}

const SHEETS: Record<string, Draw> = { lease, offer, notes, id: idPage, bill, transcript }

function pick(name: string): Draw {
  const n = name.toLowerCase()
  if (n.includes('lease')) return lease
  if (n.includes('offer')) return offer
  if (n.includes('notes')) return notes
  if (n.includes('passport')) return idPage
  if (n.includes('address')) return bill
  if (n.includes('transcript')) return transcript
  return offer
}

/** A scanner pass: grey cast, slight skew, uneven light, toner specks, soft edges. */
function scanned(src: HTMLCanvasElement, seed: number) {
  const r = rnd(seed)
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height
  const g = c.getContext('2d')!
  g.fillStyle = '#d8d6d0'; g.fillRect(0, 0, c.width, c.height)
  g.save(); g.translate(c.width / 2, c.height / 2); g.rotate((r() - 0.5) * 0.022); g.scale(0.985, 0.985)
  g.filter = 'grayscale(1) contrast(1.15) brightness(.97) blur(.45px)'
  g.drawImage(src, -src.width / 2, -src.height / 2); g.restore(); g.filter = 'none'
  const lg = g.createLinearGradient(0, 0, c.width, 0); lg.addColorStop(0, 'rgba(0,0,0,.16)'); lg.addColorStop(0.08, 'rgba(0,0,0,0)'); lg.addColorStop(0.9, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,.08)')
  g.fillStyle = lg; g.fillRect(0, 0, c.width, c.height)
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(20,20,20,${0.05 + r() * 0.25})`; g.fillRect(r() * c.width, r() * c.height, 1 + r() * 2, 1 + r() * 2) }
  return c
}

/** A slide: 16:9, title, three points and a bar chart. */
export function slide() {
  const c = document.createElement('canvas'); c.width = 1280; c.height = 720
  const g = c.getContext('2d')!
  g.fillStyle = '#fbfaf7'; g.fillRect(0, 0, 1280, 720)
  g.fillStyle = '#e8572a'; g.fillRect(80, 92, 56, 6)
  g.fillStyle = INK; g.font = `700 54px ${SANS}`; g.fillText('Q3 project review', 80, 170)
  g.font = `26px ${SANS}`; g.fillStyle = '#4b4743'
  ;['Launched in two new cities', 'Support replies under 4 hours', 'Next: offline mode'].forEach((t, i) => g.fillText(t, 80, 270 + i * 56))
  const v = [0.42, 0.55, 0.61, 0.78]
  v.forEach((h, i) => { g.fillStyle = i === 3 ? '#e8572a' : '#d9d3c9'; g.fillRect(720 + i * 110, 600 - h * 380, 70, h * 380) })
  g.fillStyle = '#7a746d'; g.font = `20px ${SANS}`; ['Q4', 'Q1', 'Q2', 'Q3'].forEach((q, i) => g.fillText(q, 738 + i * 110, 636))
  return c
}

/** A phone photo: a receipt on a dark wooden table, window light from the left. */
export function photo() {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 900
  const g = c.getContext('2d')!; const r = rnd(5)
  const bg = g.createLinearGradient(0, 0, 1200, 900); bg.addColorStop(0, '#5a4636'); bg.addColorStop(1, '#2a1f18'); g.fillStyle = bg; g.fillRect(0, 0, 1200, 900)
  for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(0,0,0,${0.05 + r() * 0.1})`; g.lineWidth = 1 + r() * 3; g.beginPath(); const y = r() * 900; g.moveTo(0, y); g.bezierCurveTo(400, y + (r() - 0.5) * 40, 800, y + (r() - 0.5) * 40, 1200, y + (r() - 0.5) * 30); g.stroke() }
  g.save(); g.translate(600, 470); g.rotate(-0.12)
  g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 40; g.shadowOffsetX = 18; g.shadowOffsetY = 22
  g.fillStyle = '#f3efe6'; g.fillRect(-190, -380, 380, 760); g.shadowColor = 'transparent'
  g.fillStyle = '#2b2826'; g.font = `700 28px ${SANS}`; g.textAlign = 'center'; g.fillText('CORNER CAFE', 0, -310)
  g.font = `20px "Courier New", monospace`; g.textAlign = 'left'
  ;[['Flat white', '3.80'], ['Croissant', '2.90'], ['Water', '1.50'], ['', ''], ['TOTAL', '8.20']].forEach(([a, b], i) => { g.fillText(a, -150, -220 + i * 40); g.textAlign = 'right'; g.fillText(b, 150, -220 + i * 40); g.textAlign = 'left' })
  g.restore()
  const lt = g.createRadialGradient(200, 300, 50, 300, 400, 1000); lt.addColorStop(0, 'rgba(255,240,215,.22)'); lt.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = lt; g.fillRect(0, 0, 1200, 900)
  const id = g.getImageData(0, 0, 1200, 900); for (let i = 0; i < id.data.length; i += 4) { const n = (r() - 0.5) * 14; id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n } g.putImageData(id, 0, 0)
  return c
}

/** A spreadsheet: column letters, months and amounts. */
export function sheet() {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 800
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 800)
  g.fillStyle = '#f1f1ef'; g.fillRect(0, 0, 1200, 40); g.fillRect(0, 0, 60, 800)
  g.strokeStyle = '#dedcd8'; g.lineWidth = 1
  for (let x = 60; x < 1200; x += 180) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, 800); g.stroke() }
  for (let y = 40; y < 800; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(1200, y + 0.5); g.stroke() }
  g.fillStyle = '#6a6560'; g.font = `18px ${SANS}`; g.textAlign = 'center'
  'ABCDEF'.split('').forEach((l, i) => g.fillText(l, 150 + i * 180, 27)); for (let i = 1; i < 20; i++) g.fillText(String(i), 30, 27 + i * 40)
  g.textAlign = 'left'; g.fillStyle = INK
  const head = ['Month', 'Rent', 'Food', 'Transport', 'Other', 'Total']
  head.forEach((h, i) => { g.font = `700 19px ${SANS}`; g.fillText(h, 72 + i * 180, 67) })
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August']
  months.forEach((m, j) => {
    const v = [900, 260 + j * 7, 64 + (j % 3) * 9, 120 + j * 11]
    g.font = `19px ${SANS}`; g.fillText(m, 72, 107 + j * 40)
    ;[...v, v.reduce((a, b) => a + b)].forEach((n, i) => { g.textAlign = 'right'; g.fillText(n.toLocaleString('en-US', { minimumFractionDigits: 2 }), 60 + (i + 2) * 180 - 12, 107 + j * 40); g.textAlign = 'left' })
  })
  g.strokeStyle = '#1f7a45'; g.lineWidth = 3; g.strokeRect(60 + 5 * 180, 80, 180, 40)
  return c
}

/** One page of a sample (or the hero's resting page), as a canvas. */
export function samplePage(name: string, kind: string | null, opts: { scan?: boolean; page?: number } = {}) {
  if (kind === 'ppt') return slide()
  if (kind === 'heic' || kind === 'image') return photo()
  if (kind === 'excel' || kind === 'csv') return sheet()
  const W = 1000, H = 1414
  const c = paperCanvas(W, H, '#f7f5ef')
  const g = c.getContext('2d')!
  g.textBaseline = 'alphabetic'
  const page = opts.page ?? 0
  if (page === 0) pick(name)(g, W, H, rnd(7))
  else { // continuation pages: body text only
    g.fillStyle = INK; g.font = `22px ${opts.scan ? SERIF : SANS}`
    const r = rnd(page * 13); let y = 120
    while (y < H - 140) { const n = 3 + Math.floor(r() * 4); y = para(g, 'The parties agree that the terms above apply for the full period and may only be changed in writing signed by both. '.repeat(n).trim(), 96, y, W - 192, 34) + 22 }
    g.font = `17px ${SERIF}`; g.textAlign = 'center'; g.fillText(`Page ${page + 1}`, W / 2, H - 54); g.textAlign = 'left'
  }
  return opts.scan ? scanned(c, 3 + page) : c
}
export { SHEETS }

export function toJpeg(c: HTMLCanvasElement, w: number) {
  const s = document.createElement('canvas'); s.width = w; s.height = Math.round((w * c.height) / c.width)
  const g = s.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, s.width, s.height)
  return s.toDataURL('image/jpeg', 0.86)
}
