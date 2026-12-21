import { ParamMap } from '@angular/router';

/** Clases del `<html>` que cambian el aspecto: las mismas que usarán los Ajustes en H1. */
export const CLASES_LETRA = { normal: '', grande: 'vt-texto-grande', 'muy-grande': 'vt-texto-muy-grande' } as const;
export type Letra = keyof typeof CLASES_LETRA;

export interface Vista {
  oscuro: boolean;
  letra: Letra;
  contraste: boolean;
  sinMovimiento: boolean;
}

export function leerVista(doc: Document): Vista {
  const c = doc.documentElement.classList;
  return {
    oscuro: c.contains('ion-palette-dark'),
    letra: c.contains('vt-texto-muy-grande') ? 'muy-grande' : c.contains('vt-texto-grande') ? 'grande' : 'normal',
    contraste: c.contains('vt-contraste'),
    sinMovimiento: c.contains('vt-sin-movimiento'),
  };
}

export function aplicarVista(doc: Document, v: Vista): void {
  const c = doc.documentElement.classList;
  c.toggle('ion-palette-dark', v.oscuro);
  c.toggle('vt-contraste', v.contraste);
  c.toggle('vt-sin-movimiento', v.sinMovimiento);
  for (const [letra, clase] of Object.entries(CLASES_LETRA)) if (clase) c.toggle(clase, v.letra === letra);
}

/** `?tema=oscuro&letra=grande&contraste=1&movimiento=0`: deja una vista lista para una captura. */
export function aplicarParametros(doc: Document, p: ParamMap): void {
  const v = leerVista(doc);
  if (p.has('tema')) v.oscuro = p.get('tema') === 'oscuro';
  if (p.has('letra')) v.letra = (p.get('letra') as Letra) in CLASES_LETRA ? (p.get('letra') as Letra) : 'normal';
  if (p.has('contraste')) v.contraste = p.get('contraste') === '1';
  if (p.has('movimiento')) v.sinMovimiento = p.get('movimiento') === '0';
  aplicarVista(doc, v);
}
