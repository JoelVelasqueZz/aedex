// `ng serve` y las pruebas. `ng build` usa environment.prod.ts (o environment.usb.ts con build:usb).
export const environment = {
  production: false,
  // Única URL a la que llama la app instalada (Android): el API gateway. En el navegador las rutas
  // son relativas y las resuelve el proxy. Con `adb reverse tcp:8080 tcp:8080` (ver README.md)
  // localhost en el teléfono es la PC. Para otro destino, cambiar aquí antes de compilar.
  gateway: 'http://localhost:8080',
};
