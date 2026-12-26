package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.usuario.Usuario;

/** Lo que puede faltar, después de la contraseña o de Google, antes de entregar una sesión. */
public interface PasoExtra {

    /**
     * Lanza si `u` todavía no puede recibir su token.
     *
     * @param googleSubPorUnir cuenta de Google que se unirá cuando termine, o `null`.
     */
    void exigir(Usuario u, String googleSubPorUnir);
}
