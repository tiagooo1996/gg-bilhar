package com.ggbilhar.unityads;

import android.app.Activity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.unity3d.ads.IUnityAdsInitializationListener;
import com.unity3d.ads.IUnityAdsLoadListener;
import com.unity3d.ads.IUnityAdsShowListener;
import com.unity3d.ads.UnityAds;

/**
 * Unity Ads premiado para o GG Bilhar — plugin Capacitor pequeno,
 * feito sob medida, embrulhando o SDK oficial do Unity Ads para
 * Android (com.unity3d.ads:unity-ads). Não existe plugin oficial do
 * Capacitor para o Unity Ads direto; este é o ponto de integração
 * que o jogo espera (ver apk/UNITY-ADS.md).
 *
 * Interface (a mesma que client/src/App.tsx chama):
 *   initialize({ gameId, testMode }) -> resolve quando o SDK
 *       terminar de inicializar; reject se falhar.
 *   loadRewarded({ placementId }) -> resolve quando o anúncio
 *       carregar; reject se falhar.
 *   showRewarded({ placementId }) -> resolve quando a exibição
 *       terminar (completa ou pulada); reject se falhar.
 *   evento "onUnityAdsReward" -> dispara SOMENTE quando o Unity
 *       reportar UnityAdsShowCompletionState.COMPLETED. Pular ou
 *       fechar antes NÃO dispara o evento, senão o jogador ganharia
 *       a recompensa sem assistir até o fim.
 */
@CapacitorPlugin(name = "UnityAds")
public class UnityAdsPlugin extends Plugin {

    private String lastPlacementId = null;

    @PluginMethod
    public void initialize(final PluginCall call) {
        final String gameId = call.getString("gameId");
        final boolean testMode = Boolean.TRUE.equals(call.getBoolean("testMode", false));
        if (gameId == null || gameId.isEmpty()) {
            call.reject("gameId is required");
            return;
        }
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("no activity");
            return;
        }
        activity.runOnUiThread(() -> UnityAds.initialize(
            activity,
            gameId,
            testMode,
            new IUnityAdsInitializationListener() {
                @Override
                public void onInitializationComplete() {
                    call.resolve();
                }

                @Override
                public void onInitializationFailed(
                    UnityAds.UnityAdsInitializationError error,
                    String message
                ) {
                    call.reject("Unity Ads init failed: " + message);
                }
            }
        ));
    }

    @PluginMethod
    public void loadRewarded(final PluginCall call) {
        final String placementId = call.getString("placementId");
        if (placementId == null || placementId.isEmpty()) {
            call.reject("placementId is required");
            return;
        }
        lastPlacementId = placementId;
        UnityAds.load(placementId, new IUnityAdsLoadListener() {
            @Override
            public void onUnityAdsAdLoaded(String placement) {
                call.resolve();
            }

            @Override
            public void onUnityAdsFailedToLoad(
                String placement,
                UnityAds.UnityAdsLoadError error,
                String message
            ) {
                call.reject("Unity Ads load failed: " + message);
            }
        });
    }

    @PluginMethod
    public void showRewarded(final PluginCall call) {
        String placementId = call.getString("placementId", lastPlacementId);
        if (placementId == null || placementId.isEmpty()) {
            call.reject("placementId is required (call loadRewarded first)");
            return;
        }
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("no activity");
            return;
        }
        final String placement = placementId;
        activity.runOnUiThread(() -> UnityAds.show(
            activity,
            placement,
            new IUnityAdsShowListener() {
                @Override
                public void onUnityAdsShowFailure(
                    String placementId,
                    UnityAds.UnityAdsShowError error,
                    String message
                ) {
                    call.reject("Unity Ads show failed: " + message);
                }

                @Override
                public void onUnityAdsShowStart(String placementId) {
                    // Nada a fazer: o crédito só vale no fim.
                }

                @Override
                public void onUnityAdsShowClick(String placementId) {
                    // Nada a fazer.
                }

                @Override
                public void onUnityAdsShowComplete(
                    String placementId,
                    UnityAds.UnityAdsShowCompletionState state
                ) {
                    if (state == UnityAds.UnityAdsShowCompletionState.COMPLETED) {
                        notifyListeners("onUnityAdsReward", new JSObject(), false);
                    }
                    call.resolve();
                }
            }
        ));
    }
}
