// Keep Firebase's push worker separate from the PWA's offline worker.
export async function registerMessagingServiceWorker(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
    scope: '/firebase-push-scope/'
  });
  if (registration.active) return registration;

  const worker = registration.installing || registration.waiting;
  if (!worker) throw new Error('Messaging service worker is unavailable');

  await new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    const cleanup = () => {
      clearTimeout(timer);
      worker.removeEventListener('statechange', onStateChange);
    };
    const onStateChange = () => {
      if (worker.state === 'activated') { cleanup(); resolve(); }
      else if (worker.state === 'redundant') { cleanup(); reject(new Error('Messaging service worker failed')); }
    };
    timer = setTimeout(() => { cleanup(); reject(new Error('Messaging service worker activation timed out')); }, 15000);
    worker.addEventListener('statechange', onStateChange);
    onStateChange();
  });
  return registration;
}

