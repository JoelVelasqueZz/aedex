package ec.vectortrack.auth.segundofactor;

import ec.vectortrack.auth.administracion.AdministracionService;
import ec.vectortrack.auth.administracion.CorteSesiones;
import ec.vectortrack.auth.autenticacion.AuthService;
import ec.vectortrack.auth.autenticacion.Dtos;
import ec.vectortrack.auth.autenticacion.EmisorTokens;
import ec.vectortrack.auth.autenticacion.GoogleService;
import ec.vectortrack.auth.errores.Errores;
import ec.vectortrack.auth.usuario.Usuario;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.OptionalLong;
import java.util.function.BooleanSupplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.server.ResponseStatusException;

/** Activar, comprobar, desactivar y restablecer. Ningún secreto ni código se escribe en el log. */
@Service
class SegundoFactorService {

    private static final Logger log = LoggerFactory.getLogger(SegundoFactorService.class);
    /** Sin 0, 1, I ni O, que se confunden al copiarlos a mano. */
    private static final String ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int CUANTOS_CODIGOS = 10;

    private final AjustesSegundoFactor ajustes;
    private final Cifrado cifrado;
    private final Totp totp;
    private final Reloj reloj;
    private final AlmacenSegundoFactor almacen;
    private final AlmacenTemporal temporal;
    private final UsuarioRepository usuarios;
    private final EmisorTokens tokens;
    private final AuthService auth;
    private final GoogleService google;
    private final AdministracionService administracion;
    private final CorteSesiones cortes;
    private final TransactionTemplate transaccion;
    private final SecureRandom azar = new SecureRandom();

    SegundoFactorService(AjustesSegundoFactor ajustes, Cifrado cifrado, Totp totp, Reloj reloj,
            AlmacenSegundoFactor almacen, AlmacenTemporal temporal, UsuarioRepository usuarios, EmisorTokens tokens,
            AuthService auth, GoogleService google, AdministracionService administracion, CorteSesiones cortes,
            PlatformTransactionManager transacciones) {
        this.ajustes = ajustes;
        this.cifrado = cifrado;
        this.totp = totp;
        this.reloj = reloj;
        this.almacen = almacen;
        this.temporal = temporal;
        this.usuarios = usuarios;
        this.tokens = tokens;
        this.auth = auth;
        this.google = google;
        this.administracion = administracion;
        this.cortes = cortes;
        this.transaccion = new TransactionTemplate(transacciones);
    }

    // --- Durante el ingreso ---

    Dtos.Token verificar(String ticket, String codigo, String recuperacion) {
        AlmacenTemporal.Pendiente p = pendiente(ticket, AlmacenTemporal.Tipo.VERIFICAR);
        Usuario u = duenoDe(p);
        AlmacenSegundoFactor.Fila fila = almacen.leer(u.getId()).orElseThrow(SegundoFactorService::vencido);
        comprobar(u.getId(), HttpStatus.UNAUTHORIZED, () -> codigo != null && !codigo.isBlank()
                ? usarCodigoDeLaApp(u.getId(), fila, codigo)
                : usarRecuperacion(u.getId(), recuperacion));
        if (!temporal.gastar(ticket)) {
            throw vencido();
        }
        if (p.googleSub() != null) {
            unirGoogle(u.getId(), p.googleSub());
        }
        return emitir(u.getId());
    }

    SegundoFactorDtos.Alta altaPendiente(String ticket) {
        Usuario u = duenoDe(pendiente(ticket, AlmacenTemporal.Tipo.ALTA));
        if (almacen.activo(u.getId())) {
            throw vencido();
        }
        return nuevoSecreto(u);
    }

    SegundoFactorDtos.SesionNueva confirmarAltaPendiente(String ticket, String codigo) {
        AlmacenTemporal.Pendiente p = pendiente(ticket, AlmacenTemporal.Tipo.ALTA);
        Usuario u = duenoDe(p);
        List<String> codigos = activar(u.getId(), codigo, p.googleSub(), HttpStatus.UNAUTHORIZED);
        temporal.descartar(ticket);
        Dtos.Token t = emitir(u.getId());
        return new SegundoFactorDtos.SesionNueva(t.accessToken(), t.tokenType(), t.expiresIn(), codigos);
    }

    // --- Desde la propia cuenta ---

    SegundoFactorDtos.Estado estado(long id) {
        Usuario u = personal(id);
        AlmacenSegundoFactor.Fila fila = almacen.leer(id).orElse(null);
        return new SegundoFactorDtos.Estado(ajustes.disponible(), fila != null,
                fila == null ? null : fila.activadoEn(), fila == null ? null : almacen.codigosRestantes(id),
                ajustes.obligatorio(u.getRol()));
    }

    SegundoFactorDtos.Alta iniciarAlta(long id, Dtos.Confirmacion persona) {
        Usuario u = personal(id);
        exigirDisponible();
        confirmar(u, persona);
        if (almacen.activo(id)) {
            throw yaActivo();
        }
        gastar(u, persona);
        return nuevoSecreto(u);
    }

    SegundoFactorDtos.Codigos confirmarAlta(long id, String codigo) {
        personal(id);
        return new SegundoFactorDtos.Codigos(activar(id, codigo, null, HttpStatus.FORBIDDEN));
    }

    /** Con la contraseña (o Google) y un código de la app o de recuperación (teléfono perdido). */
    SegundoFactorDtos.Desactivado desactivar(long id, Dtos.Confirmacion persona, String codigo, String recuperacion) {
        Usuario u = personal(id);
        confirmar(u, persona);
        AlmacenSegundoFactor.Fila fila = almacen.leer(id).orElseThrow(SegundoFactorService::noActivo);
        exigirDisponible();
        comprobar(id, HttpStatus.FORBIDDEN, () -> codigo != null && !codigo.isBlank()
                ? usarCodigoDeLaApp(id, fila, codigo)
                : usarRecuperacion(id, recuperacion));
        gastar(u, persona);
        // Si su rol lo exige, además se cierran las sesiones: la siguiente entrada pide activarlo otra vez
        boolean obligado = ajustes.obligatorio(u.getRol());
        Long corte = transaccion.execute(t -> {
            usuarios.bloquear(id);
            almacen.borrar(id);
            almacen.anotar(id, id, AlmacenSegundoFactor.Evento.DESACTIVADO);
            return obligado ? AdministracionService.momentoDeCorte() : null;
        });
        log.info("segundo factor desactivado, usuario {}", id);
        return new SegundoFactorDtos.Desactivado(false, corte != null && cortes.cortar(id, corte));
    }

    SegundoFactorDtos.Codigos regenerar(long id, Dtos.Confirmacion persona, String codigo) {
        Usuario u = personal(id);
        confirmar(u, persona);
        AlmacenSegundoFactor.Fila fila = almacen.leer(id).orElseThrow(SegundoFactorService::noActivo);
        exigirDisponible();
        comprobar(id, HttpStatus.FORBIDDEN, () -> usarCodigoDeLaApp(id, fila, codigo));
        gastar(u, persona);
        List<String> codigos = codigosNuevos();
        transaccion.executeWithoutResult(t -> {
            almacen.ponerCodigos(id, huellas(id, codigos));
            almacen.anotar(id, id, AlmacenSegundoFactor.Evento.REGENERADO);
        });
        log.info("segundo factor: códigos de recuperación regenerados, usuario {}", id);
        return new SegundoFactorDtos.Codigos(codigos);
    }

    // --- Administración ---

    SegundoFactorDtos.EstadoDeOtro estadoDe(long quien, long id) {
        administracion.exigirAdmin(quien);
        usuarios.findById(id).orElseThrow(SegundoFactorService::noExiste);
        return almacen.leer(id).map(f -> new SegundoFactorDtos.EstadoDeOtro(true, f.activadoEn()))
                .orElseGet(() -> new SegundoFactorDtos.EstadoDeOtro(false, null));
    }

    /** Nunca el propio. Cierra las sesiones de la persona; repetirlo repite el corte. */
    SegundoFactorDtos.Restablecido restablecer(long quien, long id) {
        long corte = transaccion.execute(t -> {
            if (!usuarios.bloquearAdminActivos().contains(quien)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Tu cuenta ya no puede administrar usuarios");
            }
            if (quien == id) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "No puedes restablecer tu propia verificación: desactívala desde tu cuenta");
            }
            Usuario u = usuarios.bloquear(id).orElseThrow(SegundoFactorService::noExiste);
            if (almacen.borrar(id)) {
                almacen.anotar(id, quien, AlmacenSegundoFactor.Evento.RESTABLECIDO);
                log.info("segundo factor restablecido, usuario {} por {}", id, quien);
            } else if (!AjustesSegundoFactor.admite(u.getRol())) {
                // Sin nada que quitar, cortar la sesión de un técnico solo pararía su cola de envíos
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Esa cuenta no usa verificación en dos pasos");
            }
            return AdministracionService.momentoDeCorte();
        });
        temporal.olvidar(id);
        return new SegundoFactorDtos.Restablecido(false, cortes.cortar(id, corte));
    }

    // --- Piezas ---

    /**
     * Con Google solo confirma quien no tiene contraseña: si no, una sesión de Google abierta en un equipo
     * ajeno bastaría para quitarle la protección a una cuenta que sí la tiene.
     */
    private void confirmar(Usuario u, Dtos.Confirmacion persona) {
        if (!persona.conGoogle()) {
            auth.verificar(u.getId(), persona.password());
            return;
        }
        if (!u.soloGoogle()) {
            throw Errores.con(HttpStatus.FORBIDDEN, "USA_TU_CONTRASENA", "Confirma con tu contraseña");
        }
        google.confirmar(u, persona.googleToken(), false);
    }

    /** Al final: un código mal escrito no obliga a repetir la confirmación con Google. */
    private void gastar(Usuario u, Dtos.Confirmacion persona) {
        if (persona.conGoogle()) {
            google.confirmar(u, persona.googleToken(), true);
        }
    }

    /**
     * Con la fila del usuario bloqueada (la comparte con `emitir`): si restablecieron la cuenta después de
     * comprobar el código, no hay sesión; si lo hacen después, el corte es posterior al token.
     */
    private Dtos.Token emitir(long id) {
        return transaccion.execute(t -> {
            Dtos.Token token = tokens.emitirTrasSegundoFactor(id);
            if (!almacen.activo(id)) {
                throw vencido();
            }
            return token;
        });
    }

    private SegundoFactorDtos.Alta nuevoSecreto(Usuario u) {
        exigirDisponible();
        byte[] secreto = totp.nuevoSecreto();
        temporal.guardarAlta(u.getId(), cifrado.cifrar(secreto, u.getId()));
        String texto = Totp.enBase32(secreto);
        return new SegundoFactorDtos.Alta(texto, Totp.uri(u.getEmail(), texto));
    }

    /** Queda activo solo si el primer código es correcto. Devuelve los de recuperación. */
    private List<String> activar(long id, String codigo, String googleSub, HttpStatus alFallar) {
        exigirDisponible();
        byte[] cifradoPendiente = temporal.alta(id).orElseThrow(() -> Errores.con(HttpStatus.CONFLICT, "ALTA_VENCIDA",
                "La activación venció. Empieza de nuevo"));
        byte[] secreto = cifrado.descifrar(cifradoPendiente, id);
        long[] paso = new long[1];
        comprobar(id, alFallar, () -> {
            OptionalLong hallado = paso(secreto, codigo);
            hallado.ifPresent(p -> paso[0] = p);
            return hallado.isPresent();
        });
        List<String> codigos = codigosNuevos();
        transaccion.executeWithoutResult(t -> {
            usuarios.bloquear(id).filter(Usuario::isActivo).orElseThrow(SegundoFactorService::vencido);
            if (!almacen.insertar(id, cifrado.cifrar(secreto, id), paso[0])) {
                throw yaActivo();
            }
            almacen.ponerCodigos(id, huellas(id, codigos));
            if (googleSub != null) {
                unirGoogle(id, googleSub);
            }
            almacen.anotar(id, id, AlmacenSegundoFactor.Evento.ACTIVADO);
        });
        temporal.borrarAlta(id);
        log.info("segundo factor activado, usuario {}", id);
        return codigos;
    }

    /** Cuenta el intento en Redis antes de mirarlo, para que pedir en paralelo no dé intentos de más. */
    private void comprobar(long id, HttpStatus alFallar, BooleanSupplier acierta) {
        AlmacenTemporal.Intento intento = temporal.contar(id);
        if (!intento.seComprueba()) {
            throw bloqueado(intento.esperaSegundos());
        }
        if (acierta.getAsBoolean()) {
            temporal.acertado(id);
            return;
        }
        almacen.anotar(id, id, AlmacenSegundoFactor.Evento.FALLO);
        log.info("segundo factor: código incorrecto, usuario {}", id);
        if (intento.esperaSegundos() > 0) {
            almacen.anotar(id, id, AlmacenSegundoFactor.Evento.BLOQUEO);
            log.warn("segundo factor bloqueado por intentos, usuario {}", id);
            throw bloqueado(intento.esperaSegundos());
        }
        throw Errores.con(alFallar, "CODIGO_INCORRECTO", "El código no es correcto");
    }

    private boolean usarCodigoDeLaApp(long id, AlmacenSegundoFactor.Fila fila, String codigo) {
        OptionalLong hallado = paso(cifrado.descifrar(fila.secreto(), id), codigo);
        return hallado.isPresent() && almacen.usarPaso(id, hallado.getAsLong());
    }

    /** Admite espacios al pegar. */
    private OptionalLong paso(byte[] secreto, String codigo) {
        String limpio = codigo.replaceAll("\\s", "");
        return limpio.matches("\\d{6}") ? totp.paso(secreto, limpio, reloj.ahora()) : OptionalLong.empty();
    }

    private boolean usarRecuperacion(long id, String recuperacion) {
        boolean vale = almacen.usarCodigo(id, huella(id, recuperacion));
        if (vale) {
            almacen.anotar(id, id, AlmacenSegundoFactor.Evento.RECUPERACION_USADA);
            log.info("segundo factor: código de recuperación usado, usuario {}", id);
        }
        return vale;
    }

    private List<String> codigosNuevos() {
        List<String> codigos = new ArrayList<>(CUANTOS_CODIGOS);
        while (codigos.size() < CUANTOS_CODIGOS) {
            StringBuilder c = new StringBuilder(11);
            for (int i = 0; i < 10; i++) {
                c.append(i == 5 ? "-" : "").append(ALFABETO.charAt(azar.nextInt(ALFABETO.length())));
            }
            if (!codigos.contains(c.toString())) {
                codigos.add(c.toString());
            }
        }
        return codigos;
    }

    private List<String> huellas(long id, List<String> codigos) {
        return codigos.stream().map(c -> huella(id, c)).toList();
    }

    /** Sin distinguir mayúsculas, espacios ni guiones: así se teclea. */
    private String huella(long id, String recuperacion) {
        return cifrado.huella(id + ":" + recuperacion.replaceAll("[\\s-]", "").toUpperCase(Locale.ROOT));
    }

    private AlmacenTemporal.Pendiente pendiente(String ticket, AlmacenTemporal.Tipo tipo) {
        return temporal.leer(ticket).filter(p -> p.tipo() == tipo).orElseThrow(SegundoFactorService::vencido);
    }

    /** La fila manda: si la desactivaron, le cambiaron el rol o le cortaron la sesión, el ticket ya no vale. */
    private Usuario duenoDe(AlmacenTemporal.Pendiente p) {
        Usuario u = usuarios.findById(p.usuarioId()).orElseThrow(SegundoFactorService::vencido);
        if (!u.isActivo()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Tu cuenta está desactivada");
        }
        if (!AjustesSegundoFactor.admite(u.getRol()) || cortes.corte(u.getId()) >= p.creadoMs()) {
            throw vencido();
        }
        return u;
    }

    private Usuario personal(long id) {
        Usuario u = usuarios.findById(id).filter(Usuario::isActivo)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Usuario no disponible"));
        if (!AjustesSegundoFactor.admite(u.getRol())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "La verificación en dos pasos es para supervisión y administración");
        }
        return u;
    }

    private void unirGoogle(long id, String sub) {
        try {
            if (usuarios.unirGoogle(id, sub) == 1) {
                log.info("cuenta unida con Google, usuario {}", id);
                return;
            }
        } catch (DataIntegrityViolationException e) {
            throw otraCuentaDeGoogle();
        }
        if (!usuarios.findById(id).map(u -> sub.equals(u.getGoogleSub())).orElse(false)) {
            throw otraCuentaDeGoogle();
        }
    }

    private void exigirDisponible() {
        if (!ajustes.disponible()) {
            throw AjustesSegundoFactor.noDisponible();
        }
    }

    private static ErrorResponseException vencido() {
        return Errores.con(HttpStatus.UNAUTHORIZED, "PENDIENTE_VENCIDO",
                "Se acabó el tiempo para escribir el código. Vuelve a iniciar sesión");
    }

    private static ErrorResponseException bloqueado(long segundos) {
        long minutos = Math.max(1, (segundos + 59) / 60);
        String espera = minutos > 60 ? (minutos + 59) / 60 + " h" : minutos + " min";
        ErrorResponseException e = Errores.con(HttpStatus.TOO_MANY_REQUESTS, "DEMASIADOS_INTENTOS",
                "Demasiados intentos. Espera " + espera);
        e.getBody().setProperty("esperaSegundos", segundos);
        e.getHeaders().set("Retry-After", String.valueOf(segundos));
        return e;
    }

    private static ErrorResponseException yaActivo() {
        return Errores.con(HttpStatus.CONFLICT, "YA_ACTIVO", "La verificación en dos pasos ya está activa");
    }

    private static ErrorResponseException noActivo() {
        return Errores.con(HttpStatus.CONFLICT, "NO_ACTIVO", "La verificación en dos pasos no está activa");
    }

    private static ErrorResponseException otraCuentaDeGoogle() {
        return Errores.con(HttpStatus.CONFLICT, "OTRA_CUENTA_GOOGLE", "Esa cuenta ya está unida a otra cuenta de Google");
    }

    private static ResponseStatusException noExiste() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "El usuario no existe");
    }
}
