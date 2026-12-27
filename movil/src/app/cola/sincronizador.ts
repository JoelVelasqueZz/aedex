import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Network } from '@capacitor/network';
import { Ajustes } from '../core/ajustes';
import { motivoError } from '../core/mensajes';
import { Red } from '../core/red';
import { ROL_CIUDADANO, Sesion } from '../core/sesion';
import { Trampas, nombreGuardado } from '../core/trampas';
import { ApiInspecciones, CambioNoGuardado } from './api-inspecciones';
import { OBJETO_REPORTE } from '../ciudadano/reporte';
import { ColaInspecciones, Pendiente, esInstalacion, esReporte, fotosDe } from './cola';

/** El servidor la rechazó por su contenido: repetirla tal cual no sirve. */
const RECHAZOS = [400, 403, 409, 413, 415, 422];
const ESPERA_INICIAL = 5_000;
const ESPERA_MAXIMA = 5 * 60_000;
/** Tras el límite diario de reportes: insistir antes no sirve. */
const ESPERA_LIMITE = 60 * 60_000;

/**
 * Una sola pestaña envía o edita a la vez (en el navegador puede haber varias sobre la misma cola).
 * Sin `navigator.locks` se sigue como antes: el servidor no duplica un reenvío.
 */
const enExclusiva = <T>(hacer: () => Promise<T>): Promise<T> =>
  navigator.locks ? (navigator.locks.request('aedex-cola', hacer) as Promise<T>) : hacer();

/** Si en la cola hay instalaciones: los avisos dicen entonces «registros» y no «inspecciones». */
@Injectable({ providedIn: 'root' })
export class ContenidoCola {
  readonly conInstalaciones = signal(false);
}

/**
 * Vacía la cola en orden de captura. Reenviar es seguro porque el id de cada
 * inspección se generó en el teléfono y el servidor no la duplica.
 */
@Injectable({ providedIn: 'root' })
export class Sincronizador {
  private readonly cola = inject(ColaInspecciones);
  private readonly api = inject(ApiInspecciones);
  private readonly sesion = inject(Sesion);
  private readonly red = inject(Red);
  private readonly ajustes = inject(Ajustes);
  private readonly contenido = inject(ContenidoCola);
  private readonly trampas = inject(Trampas);

  readonly pendientes = signal(0);
  readonly rechazadas = signal(0);
  // Solo informan a la interfaz; no cambian qué se envía ni cuándo
  readonly enviando = signal(false);
  readonly ultimoEnvio = signal<number | null>(null);
  readonly fallo = signal<'envio' | 'rechazo' | 'limite' | null>(null);
  private enviadas = 0;
  private enCurso?: Promise<void>;
  private otraVez = false;
  private temporizador?: ReturnType<typeof setTimeout>;
  private espera = 0;
  /** En memoria: al volver a abrir la app se prueba una vez. */
  private limite?: { usuario: string; hasta: number };

  constructor() {
    // Al iniciar con sesión guardada y después de cada login
    effect(() => {
      this.sesion.usuario();
      untracked(() => void this.sincronizar());
    });
  }

  /** Reintenta al volver la conexión. Se llama una vez, al arrancar la app. */
  async escucharRed(): Promise<void> {
    await Network.addListener('networkStatusChange', ({ connected }) => {
      if (connected) void this.sincronizar();
    });
  }

  /**
   * Con el envío automático apagado, o con «Solo Wi-Fi» y datos móviles, no envía
   * salvo que el técnico lo pida a mano (forzar): la cola espera.
   */
  sincronizar(opciones: { forzar?: boolean } = {}): Promise<void> {
    if (this.enCurso) {
      this.otraVez = true; // por si se agregó algo mientras se enviaba
      return this.enCurso;
    }
    this.enCurso = enExclusiva(() => this.vaciar(!!opciones.forzar)).finally(() => (this.enCurso = undefined));
    return this.enCurso;
  }

  enReposo(): Promise<void> {
    return this.enCurso ?? Promise.resolve();
  }

  detener(): void {
    clearTimeout(this.temporizador);
  }

  async reintentar(id: string): Promise<void> {
    await this.cola.actualizar(id, { estado: 'pendiente', motivo: undefined });
    await this.enReposo();
    await this.sincronizar({ forzar: true });
  }

  /** Una rechazada vuelve a ser borrador para corregirla en el formulario. */
  async corregir(id: string): Promise<void> {
    const p = await this.cola.buscar(id);
    // Una instalación no tiene formulario: se vuelve a medir en su pantalla
    if (!p || esInstalacion(p.datos)) return;
    if (esReporte(p.datos)) {
      await this.cola.guardarBorrador({
        usuario: p.usuario, objetoId: OBJETO_REPORTE, nombre: p.nombre, actualizado: Date.now(), canal: 'MANUAL',
        huevos: null, observaciones: '', tipoCriadero: p.datos.tipo_criadero, fotos: fotosDe(p),
      });
      return this.descartar(id);
    }
    const { objeto_id, canal, firma, formulario } = p.datos;
    await this.cola.guardarBorrador({
      usuario: p.usuario,
      objetoId: objeto_id,
      nombre: p.nombre,
      actualizado: Date.now(),
      canal,
      firma,
      estado: formulario.estado,
      huevos: formulario.huevos,
      observaciones: formulario.observaciones ?? '',
      fotos: fotosDe(p),
    });
    await this.descartar(id);
  }

  /**
   * Cambia un reporte que aún no sale, con el mismo id. false si ya no está en la cola: entonces
   * se cambia en el servidor. Espera al envío en curso y, mientras escribe, retiene el siguiente.
   */
  async editar(id: string, cambios: Pick<Pendiente, 'datos' | 'nombre' | 'ubicacionAproximada' | 'fotos'>): Promise<boolean> {
    while (this.enCurso) await this.enCurso;
    let estaba = false;
    this.enCurso = enExclusiva(async () => {
      const p = await this.cola.buscar(id);
      if (!p || p.usuario !== this.sesion.usuario()?.id) return;
      estaba = await this.cola.actualizar(id, { ...cambios, foto: undefined, estado: 'pendiente', motivo: undefined, editado: true });
    }).finally(() => (this.enCurso = undefined));
    await this.enCurso;
    await this.contar();
    if (estaba) void this.sincronizar();
    return estaba;
  }

  async descartar(id: string): Promise<void> {
    await this.cola.quitar(id);
    await this.contar();
  }

  /**
   * El servidor solo acepta instalaciones de un técnico y reportes de la ciudadanía: si a la cuenta le cambian el
   * rol, esperan sin marcarse rechazadas. El reporte, desde que el servidor lo dice (`soloCiudadania`).
   */
  esperaRol(p: Pendiente): boolean {
    const rol = this.sesion.usuario()?.rol;
    return (esInstalacion(p.datos) && rol !== 'TECNICO') || (!!p.soloCiudadania && rol !== ROL_CIUDADANO);
  }

  /** Las del usuario actual. */
  async propias(): Promise<Pendiente[]> {
    const usuario = this.sesion.usuario()?.id;
    return usuario ? (await this.cola.listar()).filter((p) => p.usuario === usuario) : [];
  }

  async contar(): Promise<void> {
    const propias = await this.propias();
    this.contenido.conInstalaciones.set(propias.some((p) => esInstalacion(p.datos)));
    this.pendientes.set(propias.filter((p) => p.estado === 'pendiente').length);
    this.rechazadas.set(propias.filter((p) => p.estado === 'rechazada').length);
  }

  private async vaciar(forzar: boolean): Promise<void> {
    this.detener();
    this.fallo.set(null);
    this.enviadas = 0;
    await this.contar();
    if (!forzar && (!this.ajustes.envioAutomatico() || (await this.red.retieneEnvio()))) return;
    this.enviando.set(true);
    try {
      do {
        this.otraVez = false;
        for (const p of await this.propias()) {
          if (p.estado !== 'pendiente' || this.esperaRol(p)) continue;
          if (!forzar && esReporte(p.datos) && this.limitado(p.usuario)) {
            this.fallo.set('limite');
            continue;
          }
          const { token } = this.sesion;
          // La lista es de antes: se envía lo que hay ahora, si sigue ahí
          const actual = await this.cola.buscar(p.id);
          if (actual?.estado !== 'pendiente') continue;
          if (await this.enviar(actual)) continue;
          // Si se entró de nuevo mientras salía con el token anterior, se empieza otra vez con el actual
          if (this.fallo() || !this.sesion.token || this.sesion.token === token) return;
          this.otraVez = true;
          break;
        }
      } while (this.otraVez);
    } finally {
      if (this.fallo() === 'limite') this.programar(this.limite!.hasta - Date.now());
      await this.contar();
      this.enviando.set(false);
      if (this.enviadas && !this.fallo()) this.ultimoEnvio.set(Date.now());
    }
  }

  private limitado(usuario: string): boolean {
    return this.limite?.usuario === usuario && Date.now() < this.limite.hasta;
  }

  private programar(ms: number): void {
    this.detener();
    this.temporizador = setTimeout(() => void this.sincronizar(), ms);
  }

  /** false si no tiene sentido seguir con la siguiente. */
  private async enviar(p: Pendiente): Promise<boolean> {
    try {
      await this.api.enviar(p);
      await this.cola.quitar(p.id);
      // Los reportes ya se ven en «Mis reportes», desde el servidor: aquí no se guarda copia
      if (!esReporte(p.datos)) {
        // Una recién instalada ya tiene el código que le puso el servidor
        const codigo = (await this.trampas.buscar(p.datos.objeto_id))?.nombre;
        await this.cola.registrarEnviada({ id: p.id, usuario: p.usuario, nombre: nombreGuardado(p.nombre, codigo), enviado: Date.now() });
      }
      this.espera = 0;
      this.enviadas++;
      return true;
    } catch (e) {
      if (e instanceof CambioNoGuardado) {
        this.fallo.set('rechazo');
        const motivo = `Tu reporte ya había llegado y el cambio no se guardó: ${motivoError(e.causa)}`;
        await this.cola.actualizar(p.id, { estado: 'rechazada', yaLlego: true, motivo, intentos: p.intentos + 1 });
        return true;
      }
      const status = e instanceof HttpErrorResponse ? e.status : 0;
      if (status === 401) return false; // el interceptor pide login; al entrar se reintenta
      if (status === 403 && esReporte(p.datos) && this.sesion.usuario()?.rol !== ROL_CIUDADANO) {
        await this.cola.actualizar(p.id, { soloCiudadania: true, intentos: p.intentos + 1 });
        return true;
      }
      if (RECHAZOS.includes(status)) {
        this.fallo.set('rechazo');
        await this.cola.actualizar(p.id, { estado: 'rechazada', motivo: motivoError(e), intentos: p.intentos + 1 });
        return true;
      }
      await this.cola.actualizar(p.id, { intentos: p.intentos + 1 });
      // El gateway también contesta 429 (demasiadas peticiones por minuto): ese no es el cupo del día
      const cupo = status === 429 && /límite/i.test((e as HttpErrorResponse).error?.message ?? '');
      if (cupo && esReporte(p.datos)) {
        this.limite = { usuario: p.usuario, hasta: Date.now() + ESPERA_LIMITE };
        this.fallo.set('limite');
        return true; // los demás reportes se saltan; las inspecciones siguen
      }
      // Sin red o fallo del servidor: se reintenta más tarde
      this.fallo.set('envio');
      this.espera = this.espera ? Math.min(this.espera * 2, ESPERA_MAXIMA) : ESPERA_INICIAL;
      this.programar(this.espera);
      return false;
    }
  }
}
