// `npm run build:usb`: la app instalada habla con el gateway de la PC por el cable.
export const environment = {
  production: true,
  // Con `adb reverse tcp:8080 tcp:8080` (ver README.md), localhost en el teléfono es la PC.
  // Va por HTTP: el APK hay que compilarlo con -PaedexUsb.
  gateway: 'http://localhost:8080',
};
