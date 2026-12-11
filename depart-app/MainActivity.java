package fr.depart.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.os.Bundle;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Copié par .github/workflows/depart-apk.yml à la place du MainActivity généré par Capacitor. */
public class MainActivity extends BridgeActivity {
    /** Chaque version publie ici depart.apk et version.txt (son versionCode). */
    private static final String REL = "https://github.com/jessux/jessux.github.io/releases/latest/download/";

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        // ponytail: ignore la taille de police d'Android (sinon tout est zoomé à 130 %+) ; remettre un plafond (ex. 115) si on veut la respecter un peu
        getBridge().getWebView().getSettings().setTextZoom(100);
        // bouton retour : le site revient à sa page précédente (departBack) ; il ne ferme l'appli que depuis l'accueil
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript("window.departBack ? departBack() : false", v -> { if (!"true".equals(v)) finish(); });
            }
        });
        update();
    }

    /** Au lancement : s'il existe une version plus récente sur GitHub, on la télécharge et on l'installe. */
    private void update() {
        final Activity me = this;
        new Thread(new Runnable() { @Override public void run() {
            try {
                long have = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
                if (Long.parseLong(new String(fetch(REL + "version.txt"), "UTF-8").trim()) <= have) return;
                byte[] apk = fetch(REL + "depart.apk");
                PackageInstaller pi = getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                PackageInstaller.Session s = pi.openSession(pi.createSession(p));
                OutputStream o = s.openWrite("depart.apk", 0, apk.length);
                o.write(apk); s.fsync(o); o.close();
                runOnUiThread(new Runnable() { @Override public void run() {
                    Toast.makeText(me, "Mise à jour de Départ… rouvrez l'appli ensuite", Toast.LENGTH_LONG).show();
                }});
                // ponytail: l'installation ferme l'appli, même si une sortie GPS vient d'être lancée ; ne vérifier qu'hors suivi si ça gêne
                Intent back = new Intent(me, MainActivity.class).setAction("fr.depart.app.MAJ");
                s.commit(PendingIntent.getActivity(me, 0, back, PendingIntent.FLAG_UPDATE_CURRENT
                        | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
                s.close();
            } catch (Exception e) { /* hors ligne, GitHub injoignable… : on garde la version installée */ }
        }}).start();
    }

    private static byte[] fetch(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(8000); c.setReadTimeout(30000);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            return out.toByteArray();
        }
    }

    /** Retour de l'installation : si le système veut une confirmation (première fois, Android < 12…), on ouvre son écran. */
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (i.getIntExtra(PackageInstaller.EXTRA_STATUS, 0) != PackageInstaller.STATUS_PENDING_USER_ACTION) return;
        Intent ok = i.getParcelableExtra(Intent.EXTRA_INTENT);
        if (ok != null) startActivity(ok);
    }
}
