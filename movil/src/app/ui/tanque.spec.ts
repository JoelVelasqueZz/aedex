import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiTanque, alturaDeNivel } from './tanque';

describe('el tanque del ciudadano', () => {
  let vista: ComponentFixture<UiTanque>;
  const $ = (s: string) => (vista.nativeElement as HTMLElement).querySelector(s);
  const crear = (nivel: number, tapado = false) => {
    vista = TestBed.createComponent(UiTanque);
    vista.componentRef.setInput('nivel', nivel);
    vista.componentRef.setInput('tapado', tapado);
    vista.detectChanges();
  };
  afterEach(() => {
    document.documentElement.classList.remove('vt-sin-movimiento');
  });

  it('sin datos está tapado y rayado, sin agua: no parece vacío ni de nivel bajo', () => {
    crear(0, true);
    expect($('.tapa')).toBeTruthy();
    expect($('.trama')).toBeTruthy();
    expect($('.agua')).toBeNull();
    expect($('.superficie')).toBeNull();
  });

  it('con datos hay agua y no hay tapa ni trama', () => {
    crear(0.2);
    expect($('.agua')).toBeTruthy();
    expect($('.tapa')).toBeNull();
    expect($('.trama')).toBeNull();
  });

  it('con «Reducir animaciones» aparece ya en su nivel, y al tocarlo no se mueve', () => {
    document.documentElement.classList.add('vt-sin-movimiento');
    crear(0.74);
    const y = Number($('.superficie')!.getAttribute('d')!.match(/^M\S+ (\S+?)L/)![1]);
    // La misma altura a la que la escala de al lado pone ese nivel
    expect(y).toBeCloseTo(alturaDeNivel(0.74) * 168, 0);
    $('svg')!.dispatchEvent(new MouseEvent('pointerdown'));
    // Angular también pide cuadros: se mira el del propio tanque
    expect(vista.componentInstance['cuadro']).toBe(0);
  });

  it('cuanto más alto el nivel, más arriba queda el agua', () => {
    expect(alturaDeNivel(0.92)).toBeLessThan(alturaDeNivel(0.2));
  });
});
