package ec.vectortrack.auth.segundofactor;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import ec.vectortrack.auth.usuario.Rol;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.apache.commons.codec.binary.Base32;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.ResultActions;

/** Segundo factor voluntario: el ajuste de obligatoriedad está apagado, como por defecto. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=" + ApoyoSegundoFactor.ADMIN,
        "app.admin.password=" + ApoyoSegundoFactor.CLAVE_ADMIN,
        "app.google.client-id=" + ApoyoSegundoFactor.CLIENTE,
        "app.segundo-factor.clave=" + ApoyoSegundoFactor.CLAVE_CIFRADO
})
@Import(ApoyoSegundoFactor.ConReloj.class)
@ExtendWith(OutputCaptureExtension.class)
class SegundoFactorFlowTest extends ApoyoSegundoFactor {

    // --- Con el ajuste apagado nada cambia ---

    @ParameterizedTest
    @EnumSource(Rol.class)
    void sinActivarloTodosLosRolesEntranComoAntes(Rol rol) throws Exception {
        crear("demo@inventado.ec", rol);
        ResultActions r = login("demo@inventado.ec", CLAVE);
        assertThat(estado(r)).isEqualTo(200);
        assertThat(cuerpo(r).get("accessToken").asText()).contains(".");
        assertThat(cuerpo(r).has("codigo")).isFalse();
    }

    // --- Activación ---

    @Test
    void activarExigeContrasenaYSoloQuedaActivoAlConfirmarElPrimerCodigo() throws Exception {
        long id = crear("sup@test.ec", Rol.SUPERVISOR);
        String sesion = sesion("sup@test.ec", CLAVE);
        JsonNode antes = cuerpo(pedir("/api/auth/me/segundo-factor", sesion));
        assertThat(antes.get("disponible").asBoolean()).isTrue();
        assertThat(antes.get("activo").asBoolean()).isFalse();
        assertThat(antes.get("obligatorio").asBoolean()).isFalse();

        assertThat(estado(publicarCon("/api/auth/me/segundo-factor/alta", sesion, Map.of("password", "equivocada1")))).isEqualTo(403);
        ResultActions alta = publicarCon("/api/auth/me/segundo-factor/alta", sesion, Map.of("password", CLAVE));
        assertThat(estado(alta)).isEqualTo(200);
        String secreto = cuerpo(alta).get("secreto").asText();
        byte[] bytes = new Base32().decode(secreto);
        assertThat(bytes).hasSize(20);
        assertThat(cuerpo(alta).get("uri").asText()).startsWith("otpauth://totp/AEDEX:")
                .contains("secret=" + secreto, "issuer=AEDEX", "algorithm=SHA1", "digits=6", "period=30");

        // Sin confirmar no hay nada guardado en la base ni se pide código al entrar
        assertThat(filas("segundo_factor")).isZero();
        assertThat(estado(login("sup@test.ec", CLAVE))).isEqualTo(200);

        ResultActions mal = publicarCon("/api/auth/me/segundo-factor/confirmar", sesion, Map.of("codigo", codigoMalo(bytes)));
        assertThat(estado(mal)).isEqualTo(403);
        assertThat(cuerpo(mal).get("codigo").asText()).isEqualTo("CODIGO_INCORRECTO");
        assertThat(filas("segundo_factor")).isZero();

        ResultActions bien = publicarCon("/api/auth/me/segundo-factor/confirmar", sesion, Map.of("codigo", codigo(bytes)));
        assertThat(estado(bien)).isEqualTo(200);
        List<String> codigos = textos(cuerpo(bien).get("codigosRecuperacion"));
        assertThat(codigos).hasSize(10).doesNotHaveDuplicates().allMatch(c -> c.matches("[A-Z2-9]{5}-[A-Z2-9]{5}"));

        ResultActions despues = pedir("/api/auth/me/segundo-factor", sesion);
        assertThat(cuerpo(despues).get("activo").asBoolean()).isTrue();
        assertThat(cuerpo(despues).get("codigosRestantes").asInt()).isEqualTo(10);
        // Ni el secreto ni los códigos vuelven a salir
        assertThat(despues.andReturn().getResponse().getContentAsString()).doesNotContain(secreto, codigos.get(0));
        assertThat(eventos(id)).containsExactly("FALLO", "ACTIVADO");
    }

    @Test
    void activarDeNuevoEstandoActivoSeRechaza() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        assertThat(estado(publicarCon("/api/auth/me/segundo-factor/alta", a.sesion(), Map.of("password", CLAVE)))).isEqualTo(409);
    }

    @ParameterizedTest
    @EnumSource(value = Rol.class, names = {"TECNICO", "CIUDADANO"})
    void tecnicoYCiudadaniaQuedanFuera(Rol rol) throws Exception {
        crear("campo@test.ec", rol);
        String sesion = sesion("campo@test.ec", CLAVE);
        assertThat(estado(pedir("/api/auth/me/segundo-factor", sesion))).isEqualTo(403);
        assertThat(estado(publicarCon("/api/auth/me/segundo-factor/alta", sesion, Map.of("password", CLAVE)))).isEqualTo(403);
    }

    @Test
    void unSupervisorQuePasaATecnicoEntraSinCodigo() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        jdbc.update("UPDATE usuario SET rol = 'TECNICO' WHERE id = ?", a.id());
        assertThat(estado(login("sup@test.ec", CLAVE))).isEqualTo(200);
    }

    // --- Ingreso ---

    @Test
    void elIngresoPideElCodigoYSoloElBuenoEntra() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");

        ResultActions mal = verificar(ticket, codigoMalo(a.secreto()));
        assertThat(estado(mal)).isEqualTo(401);
        assertThat(cuerpo(mal).get("codigo").asText()).isEqualTo("CODIGO_INCORRECTO");

        // Se puede pegar con espacios
        String bueno = codigo(a.secreto());
        ResultActions bien = verificar(ticket, " " + bueno.substring(0, 3) + " " + bueno.substring(3) + " ");
        assertThat(estado(bien)).isEqualTo(200);
        String sesion = cuerpo(bien).get("accessToken").asText();
        assertThat(cuerpo(pedir("/api/auth/me", sesion)).get("rol").asText()).isEqualTo("SUPERVISOR");
    }

    @Test
    void laContrasenaMalaSigueSinDelatarQueHaySegundoFactor() throws Exception {
        activar("sup@test.ec", Rol.SUPERVISOR);
        ResultActions r = login("sup@test.ec", "equivocada1");
        assertThat(estado(r)).isEqualTo(401);
        assertThat(cuerpo(r).has("pendiente")).isFalse();
    }

    @Test
    void elMismoCodigoNoSirveDosVeces() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String codigo = codigo(a.secreto());
        assertThat(estado(verificar(pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR"), codigo))).isEqualTo(200);
        assertThat(estado(verificar(pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR"), codigo))).isEqualTo(401);
    }

    @Test
    void dosPeticionesALaVezConElMismoCodigoSoloDejanEntrarAUna() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        for (int vuelta = 0; vuelta < 5; vuelta++) {
            siguienteIntervalo();
            almacen.delete("auth:2fa:fallos:" + a.id());
            String codigo = codigo(a.secreto());
            List<String> tickets = List.of(pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR"),
                    pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR"));
            CyclicBarrier salida = new CyclicBarrier(2);
            try (ExecutorService hilos = Executors.newFixedThreadPool(2)) {
                List<Future<Integer>> r = new ArrayList<>();
                for (String t : tickets) {
                    r.add(hilos.submit(() -> {
                        salida.await();
                        return estado(verificar(t, codigo));
                    }));
                }
                assertThat(List.of(r.get(0).get(), r.get(1).get())).containsExactlyInAnyOrder(200, 401);
            }
        }
    }

    @Test
    void seAceptaUnIntervaloDeDesfaseYNoDos() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        reloj.adelantar(Duration.ofSeconds(90));
        String viejo = codigoEn(a.secreto(), reloj.ahora().minusSeconds(60));
        String anterior = codigoEn(a.secreto(), reloj.ahora().minusSeconds(30));
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        assertThat(estado(verificar(ticket, viejo))).isEqualTo(401);
        assertThat(estado(verificar(ticket, anterior))).isEqualTo(200);
    }

    @Test
    void elTicketSirveUnaSolaVezYVence() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        var claves = almacen.keys("auth:2fa:pendiente:*");
        assertThat(claves).hasSize(1);
        String clave = claves.iterator().next();
        assertThat(clave).doesNotContain(ticket); // en Redis solo está su huella
        assertThat(almacen.getExpire(clave)).isBetween(290L, 300L);

        assertThat(estado(verificar(ticket, codigo(a.secreto())))).isEqualTo(200);
        siguienteIntervalo();
        ResultActions repetido = verificar(ticket, codigo(a.secreto()));
        assertThat(estado(repetido)).isEqualTo(401);
        assertThat(cuerpo(repetido).get("codigo").asText()).isEqualTo("PENDIENTE_VENCIDO");

        String otro = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        almacen.delete(almacen.keys("auth:2fa:pendiente:*")); // como si hubieran pasado los 5 minutos
        ResultActions vencido = verificar(otro, codigo(a.secreto()));
        assertThat(estado(vencido)).isEqualTo(401);
        assertThat(cuerpo(vencido).get("codigo").asText()).isEqualTo("PENDIENTE_VENCIDO");
    }

    @Test
    void laSesionPendienteNoAbreNingunaRuta() throws Exception {
        activar("sup@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        assertThat(ticket).doesNotContain("."); // no es un JWT: ningún servicio lo puede dar por bueno
        for (String ruta : List.of("/api/auth/me", "/api/auth/users", "/api/auth/users/nombres?ids=1",
                "/api/auth/me/segundo-factor")) {
            assertThat(estado(pedir(ruta, ticket))).as(ruta).isEqualTo(401);
        }
        assertThat(estado(publicarCon("/api/auth/me/segundo-factor/alta", ticket, Map.of("password", CLAVE)))).isEqualTo(401);
        // Y un ticket para verificar no sirve para dar de alta otro teléfono
        assertThat(estado(publicar("/api/auth/segundo-factor/alta", Map.of("pendiente", ticket)))).isEqualTo(401);
    }

    @Test
    void desactivarLaCuentaAnulaElTicket() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        jdbc.update("UPDATE usuario SET activo = false WHERE id = ?", a.id());
        assertThat(estado(verificar(ticket, codigo(a.secreto())))).isEqualTo(403);
    }

    // --- Bloqueo ---

    @Test
    void quinceCodigosErradosEnUnDiaDetienenLaCuenta24Horas() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        errar(a, 14);
        ResultActions ultimo = errarUno(a);
        assertThat(estado(ultimo)).isEqualTo(429);
        assertThat(cuerpo(ultimo).get("esperaSegundos").asLong()).isBetween(86_390L, 86_400L);
        assertThat(cuerpo(ultimo).get("detail").asText()).isEqualTo("Demasiados intentos. Espera 24 h");

        // Pasados los 15 minutos sigue detenida, también con el código bueno o uno de recuperación
        pasanQuinceMinutos(a.id());
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        assertThat(estado(verificar(ticket, codigo(a.secreto())))).isEqualTo(429);
        assertThat(estado(recuperar(ticket, a.recuperacion().get(0)))).isEqualTo(429);
        assertThat(eventos(a.id())).filteredOn("FALLO"::equals).hasSize(15);

        almacen.delete("auth:2fa:diario:" + a.id()); // como si hubieran pasado las 24 horas
        assertThat(estado(verificar(ticket, codigo(a.secreto())))).isEqualTo(200);
    }

    @Test
    void acertarNoBorraLaCuentaDelDiaNiSumaEnElla() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        for (int ronda = 0; ronda < 3; ronda++) {
            errar(a, 4);
            String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
            assertThat(estado(verificar(ticket, codigo(a.secreto())))).isEqualTo(200);
            siguienteIntervalo();
        }
        assertThat(almacen.opsForValue().get("auth:2fa:diario:" + a.id())).isEqualTo("12");
        errar(a, 2);
        assertThat(cuerpo(errarUno(a)).get("esperaSegundos").asLong()).isGreaterThan(86_000L);
    }

    @Test
    void insistirDuranteLaEsperaNoGastaElTopeDelDia() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        errar(a, 5);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        for (int i = 0; i < 20; i++) {
            assertThat(estado(verificar(ticket, codigoMalo(a.secreto())))).isEqualTo(429);
        }
        assertThat(almacen.opsForValue().get("auth:2fa:diario:" + a.id())).isEqualTo("5");
    }

    @Test
    void restablecerTambienQuitaElTopeDelDia() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        errar(a, 15);
        assertThat(almacen.hasKey("auth:2fa:diario:" + a.id())).isTrue();
        assertThat(estado(borrar("/api/auth/users/" + a.id() + "/segundo-factor", sesion(ADMIN, CLAVE_ADMIN)))).isEqualTo(200);
        assertThat(almacen.hasKey("auth:2fa:diario:" + a.id())).isFalse();
    }

    /** Códigos errados en tandas, saltando la espera de 15 minutos como si hubiera pasado. */
    private void errar(Activado a, int cuantos) throws Exception {
        for (int i = 0; i < cuantos; i++) {
            errarUno(a);
        }
    }

    private ResultActions errarUno(Activado a) throws Exception {
        String clave = "auth:2fa:fallos:" + a.id();
        if ("5".equals(almacen.opsForValue().get(clave))) {
            pasanQuinceMinutos(a.id());
        }
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        return verificar(ticket, codigoMalo(a.secreto()));
    }

    private void pasanQuinceMinutos(long id) {
        almacen.delete("auth:2fa:fallos:" + id);
    }

    @Test
    void cincoFallosObligaAEsperarYSeDiceCuanto() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        for (int i = 0; i < 4; i++) {
            assertThat(estado(verificar(ticket, codigoMalo(a.secreto())))).isEqualTo(401);
        }
        ResultActions quinto = verificar(ticket, codigoMalo(a.secreto()));
        assertThat(estado(quinto)).isEqualTo(429);
        assertThat(cuerpo(quinto).get("codigo").asText()).isEqualTo("DEMASIADOS_INTENTOS");
        assertThat(cuerpo(quinto).get("esperaSegundos").asLong()).isBetween(890L, 900L);
        assertThat(quinto.andReturn().getResponse().getHeader("Retry-After")).isNotBlank();
        assertThat(almacen.getExpire("auth:2fa:fallos:" + a.id())).isBetween(890L, 900L);

        // Ni el código bueno, ni un ticket nuevo, ni un código de recuperación
        assertThat(estado(verificar(ticket, codigo(a.secreto())))).isEqualTo(429);
        String nuevo = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        assertThat(estado(verificar(nuevo, codigo(a.secreto())))).isEqualTo(429);
        assertThat(estado(recuperar(nuevo, a.recuperacion().get(0)))).isEqualTo(429);
        assertThat(eventos(a.id())).containsSubsequence("FALLO", "FALLO", "BLOQUEO");

        almacen.delete("auth:2fa:fallos:" + a.id()); // como si hubieran pasado los 15 minutos
        assertThat(estado(verificar(nuevo, codigo(a.secreto())))).isEqualTo(200);
    }

    @Test
    void unAciertoBorraLosFallosAnteriores() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        for (int i = 0; i < 4; i++) {
            verificar(ticket, codigoMalo(a.secreto()));
        }
        assertThat(estado(verificar(ticket, codigo(a.secreto())))).isEqualTo(200);
        assertThat(almacen.hasKey("auth:2fa:fallos:" + a.id())).isFalse();
    }

    // --- Recuperación ---

    @Test
    void unCodigoDeRecuperacionSirveUnaSolaVez() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String codigo = a.recuperacion().get(3);
        // En minúsculas, sin guion y con espacios también vale: así se teclea
        ResultActions r = recuperar(pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR"),
                " " + codigo.toLowerCase().replace("-", " ") + " ");
        assertThat(estado(r)).isEqualTo(200);
        assertThat(estado(recuperar(pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR"), codigo))).isEqualTo(401);
        String sesion = cuerpo(r).get("accessToken").asText();
        assertThat(cuerpo(pedir("/api/auth/me/segundo-factor", sesion)).get("codigosRestantes").asInt()).isEqualTo(9);
        assertThat(eventos(a.id())).contains("RECUPERACION_USADA");
    }

    @Test
    void hayQueEnviarUnCodigoODeRecuperacionPeroNoAmbos() throws Exception {
        activar("sup@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        assertThat(estado(publicar("/api/auth/segundo-factor", Map.of("pendiente", ticket)))).isEqualTo(400);
        assertThat(estado(publicar("/api/auth/segundo-factor",
                Map.of("pendiente", ticket, "codigo", "123456", "recuperacion", "AAAAA-BBBBB")))).isEqualTo(400);
    }

    // --- Google ---

    @Test
    void entrarConGoogleTambienPideElCodigoYLaUnionEsperaAQueSeValide() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);

        String porUnir = pendiente(google(tokenGoogle("g-1", "sup@test.ec"), false, CLAVE), "SEGUNDO_FACTOR");
        assertThat(googleSub(a.id())).isNull();
        assertThat(estado(verificar(porUnir, codigoMalo(a.secreto())))).isEqualTo(401);
        assertThat(googleSub(a.id())).isNull();
        assertThat(estado(verificar(porUnir, codigo(a.secreto())))).isEqualTo(200);
        assertThat(googleSub(a.id())).isEqualTo("g-1");

        siguienteIntervalo();
        String unida = pendiente(google(tokenGoogle("g-1", "sup@test.ec"), false, null), "SEGUNDO_FACTOR");
        assertThat(estado(verificar(unida, codigo(a.secreto())))).isEqualTo(200);
    }

    // --- Desactivar y regenerar ---

    @Test
    void desactivarPideContrasenaYCodigoVigente() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String ruta = "/api/auth/me/segundo-factor/desactivar";
        assertThat(estado(publicarCon(ruta, a.sesion(), Map.of("password", CLAVE)))).isEqualTo(400);
        assertThat(estado(publicarCon(ruta, a.sesion(), Map.of("password", "equivocada1", "codigo", codigo(a.secreto())))))
                .isEqualTo(403);
        assertThat(estado(publicarCon(ruta, a.sesion(), Map.of("password", CLAVE, "codigo", codigoMalo(a.secreto())))))
                .isEqualTo(403);
        ResultActions r = publicarCon(ruta, a.sesion(), Map.of("password", CLAVE, "codigo", codigo(a.secreto())));
        assertThat(estado(r)).isEqualTo(200);
        assertThat(cuerpo(r).get("sesionCerrada").asBoolean()).isFalse();
        assertThat(filas("segundo_factor")).isZero();
        assertThat(filas("segundo_factor_codigo")).isZero();
        assertThat(estado(login("sup@test.ec", CLAVE))).isEqualTo(200);
        assertThat(eventos(a.id())).contains("DESACTIVADO");
    }

    @Test
    void conElTelefonoPerdidoSeDesactivaConUnCodigoDeRecuperacion() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        assertThat(estado(publicarCon("/api/auth/me/segundo-factor/desactivar", a.sesion(),
                Map.of("password", CLAVE, "recuperacion", a.recuperacion().get(0))))).isEqualTo(200);
        assertThat(filas("segundo_factor")).isZero();
    }

    @Test
    void regenerarPideContrasenaYCodigoDeLaAppYAnulaLosAnteriores() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String ruta = "/api/auth/me/segundo-factor/codigos";
        assertThat(estado(publicarCon(ruta, a.sesion(), Map.of("password", "equivocada1", "codigo", codigo(a.secreto())))))
                .isEqualTo(403);
        assertThat(estado(publicarCon(ruta, a.sesion(), Map.of("password", CLAVE, "codigo", a.recuperacion().get(0)))))
                .isIn(400, 403);
        ResultActions r = publicarCon(ruta, a.sesion(), Map.of("password", CLAVE, "codigo", codigo(a.secreto())));
        assertThat(estado(r)).isEqualTo(200);
        List<String> nuevos = textos(cuerpo(r).get("codigosRecuperacion"));
        assertThat(nuevos).hasSize(10).doesNotContainAnyElementsOf(a.recuperacion());

        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        assertThat(estado(recuperar(ticket, a.recuperacion().get(1)))).isEqualTo(401);
        assertThat(estado(recuperar(ticket, nuevos.get(1)))).isEqualTo(200);
        assertThat(eventos(a.id())).contains("REGENERADO");
    }

    // --- Restablecer ---

    @Test
    void unAdminRestableceElDeOtroYEsoCierraSusSesiones() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String admin = sesion(ADMIN, CLAVE_ADMIN);
        String ruta = "/api/auth/users/" + a.id() + "/segundo-factor";
        assertThat(cuerpo(pedir(ruta, admin)).get("activo").asBoolean()).isTrue();

        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        long antes = System.currentTimeMillis();
        ResultActions r = borrar(ruta, admin);
        assertThat(estado(r)).isEqualTo(200);
        assertThat(cuerpo(r).get("activo").asBoolean()).isFalse();
        assertThat(cuerpo(r).get("sesion_cortada").asBoolean()).isTrue();
        assertThat(Long.parseLong(almacen.opsForValue().get("auth:corte:" + a.id())))
                .isBetween(antes, System.currentTimeMillis());

        assertThat(filas("segundo_factor")).isZero();
        assertThat(estado(verificar(ticket, codigo(a.secreto())))).isEqualTo(401);
        assertThat(estado(login("sup@test.ec", CLAVE))).isEqualTo(200);
        assertThat(jdbc.queryForObject("SELECT actor_id FROM segundo_factor_registro WHERE evento = 'RESTABLECIDO'",
                Long.class)).isEqualTo(idDe(ADMIN));
    }

    @Test
    void nadieRestableceElSuyoNiUnSupervisorElDeOtros() throws Exception {
        String admin = sesion(ADMIN, CLAVE_ADMIN);
        Activado yo = activar(idDe(ADMIN), admin, CLAVE_ADMIN);
        assertThat(estado(borrar("/api/auth/users/" + yo.id() + "/segundo-factor", admin))).isEqualTo(409);
        assertThat(filas("segundo_factor")).isEqualTo(1);

        crear("sup@test.ec", Rol.SUPERVISOR);
        String sup = sesion("sup@test.ec", CLAVE);
        assertThat(estado(borrar("/api/auth/users/" + yo.id() + "/segundo-factor", sup))).isEqualTo(403);
        assertThat(filas("segundo_factor")).isEqualTo(1);
    }

    // --- Cómo se guarda y qué queda escrito ---

    @Test
    void elSecretoQuedaCifradoYLosCodigosConHash() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String guardado = HexFormat.of().formatHex(
                jdbc.queryForObject("SELECT secreto FROM segundo_factor WHERE usuario_id = ?", byte[].class, a.id()));
        assertThat(guardado).hasSizeGreaterThan(2 * (12 + 20))
                .doesNotContain(HexFormat.of().formatHex(a.secreto()));
        List<String> hashes = jdbc.queryForList("SELECT hash FROM segundo_factor_codigo WHERE usuario_id = ?", String.class, a.id());
        assertThat(hashes).hasSize(10).allMatch(h -> h.matches("[0-9a-f]{64}"));
        for (String c : a.recuperacion()) {
            assertThat(String.join(" ", hashes)).doesNotContain(c, c.replace("-", ""));
        }
    }

    @Test
    void niSecretosNiCodigosNiTicketsQuedanEnLosLogs(CapturedOutput salida) throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String codigo = codigo(a.secreto());
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        verificar(ticket, codigoMalo(a.secreto()));
        verificar(ticket, codigo);
        recuperar(pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR"), a.recuperacion().get(0));
        assertThat(salida.getAll()).contains("segundo factor")
                .doesNotContain(a.secretoTexto(), ticket, a.recuperacion().get(0), a.recuperacion().get(0).replace("-", ""),
                        "sup@test.ec", CLAVE_CIFRADO, Base64.getEncoder().encodeToString(a.secreto()),
                        HexFormat.of().formatHex(a.secreto()));
        assertThat(salida.getAll()).doesNotContainPattern("\\b" + codigo + "\\b");
    }

    @Test
    void elRegistroSeConserva90Dias() throws Exception {
        jdbc.update("INSERT INTO segundo_factor_registro (usuario_id, actor_id, evento, en) "
                + "VALUES (999, 999, 'FALLO', now() - interval '91 days')");
        jdbc.update("INSERT INTO segundo_factor_registro (usuario_id, actor_id, evento, en) "
                + "VALUES (998, 998, 'FALLO', now() - interval '89 days')");
        activar("sup@test.ec", Rol.SUPERVISOR);
        assertThat(jdbc.queryForList("SELECT usuario_id FROM segundo_factor_registro WHERE usuario_id > 900", Long.class))
                .containsExactly(998L);
    }

    @Test
    void borrarLaCuentaSeLlevaSuSegundoFactor() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        jdbc.update("DELETE FROM usuario WHERE id = ?", a.id());
        assertThat(filas("segundo_factor")).isZero();
        assertThat(filas("segundo_factor_codigo")).isZero();
    }

    private int filas(String tabla) {
        return jdbc.queryForObject("SELECT count(*) FROM " + tabla, Integer.class);
    }

    private static List<String> textos(JsonNode lista) {
        List<String> r = new ArrayList<>();
        lista.forEach(n -> r.add(n.asText()));
        return r;
    }
}
