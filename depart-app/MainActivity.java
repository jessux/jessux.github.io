package fr.depart.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.credentials.CreateCredentialResponse;
import androidx.credentials.CreatePublicKeyCredentialRequest;
import androidx.credentials.CreatePublicKeyCredentialResponse;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.GetPublicKeyCredentialOption;
import androidx.credentials.PublicKeyCredential;
import androidx.credentials.SignalCredentialStateResponse;
import androidx.credentials.SignalUnknownCredentialRequest;
import androidx.credentials.exceptions.CreateCredentialException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.publickeycredential.SignalCredentialStateException;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Collections;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import org.json.JSONObject;

/** Copié par .github/workflows/depart-apk.yml à la place du MainActivity généré par Capacitor. */
public class MainActivity extends BridgeActivity {
    /** Chaque version publie ici depart.apk et version.txt (son versionCode). */
    private static final String REL = "https://github.com/jessux/jessux.github.io/releases/latest/download/";

    @android.annotation.SuppressLint({"RequiresFeature", "UnsafeOptInUsageError"})
    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        EdgeToEdge.enable(this);  // Capacitor 9 : obligatoire ; la page reste entre les barres (pas de viewport-fit=cover)
        // ponytail: ignore la taille de police d'Android (sinon tout est zoomé à 130 %+) ; remettre un plafond (ex. 115) si on veut la respecter un peu
        getBridge().getWebView().getSettings().setTextZoom(100);
        // clés d'accès (passkeys) dans la page : le lien appli ↔ jessux.github.io est prouvé par /.well-known/assetlinks.json (empreinte du certificat de l'APK)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION))
            WebSettingsCompat.setWebAuthenticationSupport(getBridge().getWebView().getSettings(), WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP);
        // clés d'accès en natif (Credential Manager) : la WebView renvoie NotReadableError sur certains téléphones, Chrome et l'appel natif non
        getBridge().getWebView().addJavascriptInterface(new Passkeys(), "DepartPasskey");
        // bouton retour : le site revient à sa page précédente (departBack) ; il ne ferme l'appli que depuis l'accueil
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript("window.departBack ? departBack() : false", v -> { if (!"true".equals(v)) finish(); });
            }
        });
        if (!installResult(getIntent())) update();
    }

    /** window.DepartPasskey.create/get(id, optionsJSON) → window.departPasskeyDone(id, réponseJSON | null, erreur | null). Seulement depuis jessux.github.io. */
    private class Passkeys {
        private final Executor ui = r -> runOnUiThread(r);
        @JavascriptInterface public void create(final String id, final String json) {
            runOnUiThread(() -> {
                if (!fromSite()) { done(id, null, "page non autorisée"); return; }
                CredentialManager.create(MainActivity.this).createCredentialAsync(MainActivity.this, new CreatePublicKeyCredentialRequest(json), new CancellationSignal(), ui,
                    new CredentialManagerCallback<CreateCredentialResponse, CreateCredentialException>() {
                        @Override public void onResult(CreateCredentialResponse r) { done(id, ((CreatePublicKeyCredentialResponse) r).getRegistrationResponseJson(), null); }
                        @Override public void onError(CreateCredentialException e) { done(id, null, e.getType() + " " + e.getMessage()); }
                    });
            });
        }
        @JavascriptInterface public void get(final String id, final String json) {
            runOnUiThread(() -> {
                if (!fromSite()) { done(id, null, "page non autorisée"); return; }
                GetCredentialRequest req = new GetCredentialRequest(Collections.singletonList(new GetPublicKeyCredentialOption(json)));
                CredentialManager.create(MainActivity.this).getCredentialAsync(MainActivity.this, req, new CancellationSignal(), ui,
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override public void onResult(GetCredentialResponse r) {
                            Credential c = r.getCredential();
                            if (c instanceof PublicKeyCredential) done(id, ((PublicKeyCredential) c).getAuthenticationResponseJson(), null); else done(id, null, "pas une clé d'accès");
                        }
                        @Override public void onError(GetCredentialException e) { done(id, null, e.getType() + " " + e.getMessage()); }
                    });
            });
        }
        /** « Tout supprimer » : signale au gestionnaire de mots de passe que cette clé n'existe plus sur le serveur (il la retire). */
        @JavascriptInterface public void forget(final String credentialId) {
            runOnUiThread(() -> {
                if (!fromSite()) return;
                try {
                    String json = new JSONObject().put("rpId", "jessux.github.io").put("credentialId", credentialId).toString();
                    CredentialManager.create(MainActivity.this).signalCredentialStateAsync(new SignalUnknownCredentialRequest(json), ui,
                        new CredentialManagerCallback<SignalCredentialStateResponse, SignalCredentialStateException>() {
                            @Override public void onResult(SignalCredentialStateResponse r) {}
                            @Override public void onError(SignalCredentialStateException e) {}
                        });
                } catch (Exception e) { /* ponytail: sans retour ; au pire la clé reste dans le gestionnaire et ne mène nulle part */ }
            });
        }
    }
    private boolean fromSite() { String u = getBridge().getWebView().getUrl(); return u != null && u.startsWith("https://jessux.github.io/"); }
    private void done(String id, String json, String err) {
        final String js = "window.departPasskeyDone && departPasskeyDone(" + JSONObject.quote(id) + "," + (json == null ? "null" : JSONObject.quote(json)) + "," + (err == null ? "null" : JSONObject.quote(err)) + ")";
        runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(js, null));
    }

    private void toast(final String t) {
        runOnUiThread(() -> Toast.makeText(this, t, Toast.LENGTH_LONG).show());
    }

    /** Vrai si le site signale une sortie GPS en cours (on n'installe pas : l'installation ferme l'appli). */
    private boolean busy() throws InterruptedException {
        final boolean[] r = { false }; final CountDownLatch done = new CountDownLatch(1);
        runOnUiThread(() -> getBridge().getWebView().evaluateJavascript("window.departBusy ? departBusy() : false", v -> { r[0] = "true".equals(v); done.countDown(); }));
        done.await(); return r[0];
    }

    /** Au lancement : s'il existe une version plus récente sur GitHub, on la télécharge et on l'installe. */
    private void update() {
        final Activity me = this;
        new Thread(() -> {
            long want;
            try {
                long have = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
                want = Long.parseLong(new String(fetch(REL + "version.txt"), "UTF-8").trim());
                if (want <= have) return;
            } catch (Exception e) { return; } // hors ligne, GitHub injoignable… : on garde la version installée
            try {
                toast("Nouvelle version de Départ (v" + want + ") : téléchargement…");
                byte[] apk = fetch(REL + "depart.apk");
                // ponytail: sortie en cours = on attend la fin (vérifié chaque minute) ; l'APK reste en mémoire en attendant
                while (busy()) Thread.sleep(60000);
                PackageInstaller pi = getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                PackageInstaller.Session s = pi.openSession(pi.createSession(p));
                OutputStream o = s.openWrite("depart.apk", 0, apk.length);
                o.write(apk); s.fsync(o); o.close();
                toast("Installation de Départ v" + want + "… rouvre l'appli dans quelques secondes");
                Intent back = new Intent(me, MainActivity.class).setAction("fr.depart.app.MAJ");
                s.commit(PendingIntent.getActivity(me, 0, back, PendingIntent.FLAG_UPDATE_CURRENT
                        | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
                s.close();
            } catch (Exception e) { manual(); }
        }).start();
    }

    /** Plan B (téléphone qui bloque l'installation, ex. Xiaomi) : on ouvre le lien de l'APK dans le navigateur. */
    private void manual() {
        toast("Le téléphone a bloqué la mise à jour : installe depart.apk depuis le navigateur");
        runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(REL + "depart.apk"))); } catch (Exception ignored) {} });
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

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        installResult(i);
    }

    /** Retour de l'installation (onNewIntent, ou onCreate si l'appli avait été fermée entre-temps). */
    private boolean installResult(Intent i) {
        if (i == null || !"fr.depart.app.MAJ".equals(i.getAction())) return false;
        int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_SUCCESS);
        if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            // Android demande une confirmation (première mise à jour, source à autoriser…) : on ouvre son écran
            Intent ok = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (ok != null) try { startActivity(ok); return true; } catch (Exception ignored) {}
            manual();
        } else if (st != PackageInstaller.STATUS_SUCCESS && st != PackageInstaller.STATUS_FAILURE_ABORTED) manual();
        // STATUS_FAILURE_ABORTED = l'utilisateur a dit non : on réessaiera au prochain lancement
        return true;
    }
}
