const statusMessage = document.getElementById("pushStatus");
const enableButton = document.getElementById("enablePush");
const disableButton = document.getElementById("disablePush");
let activeMessaging;

if (statusMessage && enableButton && disableButton && "serviceWorker" in navigator && "Notification" in window) {
  const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content;
  const csrfHeader = document.querySelector('meta[name="csrf-header"]')?.content;
  enableButton.dataset.loading = "false";
  disableButton.dataset.loading = "false";

  function startPushLoading(button, message) {
    const region = button.closest(".request-hero");
    return window.ProjectLoading && region
      ? window.ProjectLoading.start(region, message, {
        hints: [
          "Estamos conectando este dispositivo de forma segura.",
          "Mantén esta página abierta mientras termina la configuración.",
          "El estado final aparecerá aquí cuando esté listo."
        ]
      })
      : null;
  }

  function fetchWithTimeout(url, options, timeoutMs = 10000) {
    if (typeof AbortController !== "function") {
      return fetch(url, options);
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, { ...options, signal: controller.signal })
      .finally(() => window.clearTimeout(timer));
  }

  async function requestJson(url) {
    const response = await fetchWithTimeout(url, { credentials: "same-origin" });
    if (!response.ok) {
      throw new Error(`No se pudo cargar la configuración de notificaciones (${response.status}).`);
    }
    return response.json();
  }

  async function saveToken(url, method, token) {
    const headers = { "Content-Type": "application/json" };
    if (csrfToken && csrfHeader) headers[csrfHeader] = csrfToken;
    const response = await fetchWithTimeout(url, {
      method,
      credentials: "same-origin",
      headers,
      body: JSON.stringify({ token })
    });
    if (!response.ok) {
      throw new Error(`No se pudo actualizar este dispositivo (${response.status}).`);
    }
  }

  enableButton.addEventListener("click", async () => {
    enableButton.disabled = true;
    enableButton.setAttribute("aria-busy", "true");
    statusMessage.textContent = "Conectando las notificaciones…";
    const loading = startPushLoading(enableButton, "Conectando las notificaciones…");
    try {
      loading?.update("Verificando configuración del servidor…", "Confirmando credenciales de mensajería segura.");
      const config = await requestJson("/api/firebase/config");
      if (!config.pushConfigured) {
        throw new Error("Falta configurar FIREBASE_VAPID_KEY en el servidor.");
      }
      loading?.update("Solicitando permiso del navegador…", "Acepta la ventana del navegador si aparece para recibir avisos.");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("El navegador no concedió permiso para mostrar notificaciones.");
      }
      loading?.update("Registrando servicio en segundo plano…", "Configurando canal de recepción en este navegador.");
      const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
      const { getApp, getApps, initializeApp } = await import("https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js");
      const { getMessaging, getToken } = await import("https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging.js");
      const firebaseConfig = {
        apiKey: config.apiKey,
        authDomain: config.authDomain,
        projectId: config.projectId,
        storageBucket: config.storageBucket,
        messagingSenderId: config.messagingSenderId,
        appId: config.appId,
        measurementId: config.measurementId
      };
      const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
      const messaging = getMessaging(app);
      activeMessaging = messaging;
      loading?.update("Vinculando este dispositivo…", "Generando y guardando la suscripción cifrada.");
      const token = await getToken(messaging, {
        vapidKey: config.vapidKey,
        serviceWorkerRegistration: registration
      });
      if (!token) throw new Error("Firebase no devolvió un token para este dispositivo.");
      await saveToken("/api/admin/push-subscriptions", "POST", token);
      disableButton.dataset.token = token;
      disableButton.hidden = false;
      statusMessage.textContent = "Este dispositivo recibirá notificaciones de solicitudes ADMIN.";
    } catch (error) {
      statusMessage.textContent = error instanceof Error ? error.message : "No se pudieron activar las notificaciones.";
    } finally {
      if (loading) loading.stop();
      enableButton.removeAttribute("aria-busy");
      enableButton.disabled = false;
    }
  });

  disableButton.addEventListener("click", async () => {
    const token = disableButton.dataset.token;
    if (!token) return;
    disableButton.disabled = true;
    disableButton.setAttribute("aria-busy", "true");
    const loading = startPushLoading(disableButton, "Desactivando las notificaciones…");
    try {
      if (activeMessaging) {
        const { deleteToken } = await import("https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging.js");
        await deleteToken(activeMessaging);
      }
      loading?.update("Cerrando suscripción del dispositivo…", "Eliminando el registro en el servidor.");
      await saveToken("/api/admin/push-subscriptions", "DELETE", token);
      disableButton.hidden = true;
      statusMessage.textContent = "Se desactivaron las notificaciones para este dispositivo.";
    } catch (error) {
      statusMessage.textContent = error instanceof Error ? error.message : "No se pudieron desactivar las notificaciones.";
    } finally {
      if (loading) loading.stop();
      disableButton.removeAttribute("aria-busy");
      disableButton.disabled = false;
    }
  });
}
