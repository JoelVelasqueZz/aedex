package ec.vectortrack.campo;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Abre la ficha de la app en los ajustes del sistema (permisos de cámara y
 * ubicación). Ningún plugin oficial de Capacitor lo hace; en la web se llama
 * desde core/permisos.ts.
 */
@CapacitorPlugin(name = "AjustesSistema")
public class AjustesSistemaPlugin extends Plugin {

    @PluginMethod
    public void abrir(PluginCall call) {
        Intent intent = new Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", getContext().getPackageName(), null)
        );
        lanzar(call, intent);
    }

    /** Los ajustes de notificaciones de la app (no los de alarmas). */
    @PluginMethod
    public void abrirNotificaciones(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        lanzar(call, intent);
    }

    private void lanzar(PluginCall call, Intent intent) {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No se pudieron abrir los ajustes del sistema", e);
        }
    }
}
