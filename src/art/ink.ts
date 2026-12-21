// Shared palette for every drawing, after the outlined-cartoon style:
// a warm near-black ink outline on flat fills, three line weights,
// colour only inside the drawings, never as big page slabs.
export const INK = '#1e1b1b'
export const C = {
  paper: '#ffffff',
  cream: '#fff8ef',
  peri: '#6b7fd4',
  periShade: '#4c5fb6',
  periPale: '#dfe4f8',
  tomato: '#e5574a',
  tomatoShade: '#b83a2f',
  tomatoPale: '#fde3df',
  sun: '#f6c343',
  sunShade: '#d99a1e',
  sunPale: '#fff1c9',
  leaf: '#4ea54a',
  leafShade: '#2f7f2c',
  leafPale: '#e3f2df',
  blush: '#f6a3b6',
  blushPale: '#fde0e5',
  orange: '#f08a3c',
  orangePale: '#feead9',
  grey: '#b9b4c4',
  greyPale: '#e6e3ee',
  mouth: '#8a1b1b',
  tongue: '#ec7d78',
}
export const WO = 2.5 // silhouettes
export const W = 2 // parts
export const WI = 1.5 // details

import type { Kind } from '../data'
export const KIND_ART: Record<Kind, { fill: string; pale: string; tag: string }> = {
  pdf: { fill: C.tomato, pale: C.tomatoPale, tag: 'PDF' },
  word: { fill: C.peri, pale: C.periPale, tag: 'DOC' },
  ppt: { fill: C.orange, pale: C.orangePale, tag: 'PPT' },
  excel: { fill: C.leaf, pale: C.leafPale, tag: 'XLS' },
  csv: { fill: C.leaf, pale: C.leafPale, tag: 'CSV' },
  image: { fill: C.sun, pale: C.sunPale, tag: 'IMG' },
  heic: { fill: C.sun, pale: C.sunPale, tag: 'HEIC' },
  text: { fill: C.grey, pale: C.greyPale, tag: 'TXT' },
  html: { fill: C.grey, pale: C.greyPale, tag: 'WEB' },
  epub: { fill: C.blush, pale: C.blushPale, tag: 'BOOK' },
  json: { fill: C.grey, pale: C.greyPale, tag: 'JSON' },
  zip: { fill: C.sunShade, pale: C.sunPale, tag: 'ZIP' },
}
