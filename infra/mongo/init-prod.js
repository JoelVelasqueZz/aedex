// Producción: inicia rs0 y deja los usuarios de cada servicio con los permisos justos.
// Se puede repetir: actualiza roles y contraseñas sin duplicar. No imprime secretos.
const env = process.env;
const NODOS = 'mongo1:27018,mongo2:27019,mongo3:27020';

db.getSiblingDB('admin').auth(env.MONGO_ROOT_USER, env.MONGO_ROOT_PASSWORD);

try {
  rs.initiate({
    _id: 'rs0',
    members: [
      { _id: 0, host: 'mongo1:27018', priority: 2 },
      { _id: 1, host: 'mongo2:27019' },
      { _id: 2, host: 'mongo3:27020' },
    ],
  });
  print('Replica set rs0 iniciado');
} catch (e) {
  if (e.codeName !== 'AlreadyInitialized') throw e;
  print('Replica set rs0 ya estaba iniciado');
}

// Conexión al replica set: espera y escribe en el primario, sea cual sea
const clave = encodeURIComponent(env.MONGO_ROOT_PASSWORD);
const admin = new Mongo(
  `mongodb://${env.MONGO_ROOT_USER}:${clave}@${NODOS}/?replicaSet=rs0&authSource=admin&serverSelectionTimeoutMS=90000`,
).getDB('admin');

// readWrite no incluye collMod, y ms3 y ms6 lo usan en cada arranque para aplicar sus validadores
function rolCollMod(rol, bases) {
  const privileges = bases.map((base) => ({ resource: { db: base, collection: '' }, actions: ['collMod'] }));
  if (admin.getRole(rol)) admin.updateRole(rol, { privileges, roles: [] });
  else admin.createRole({ role: rol, privileges, roles: [] });
  return { role: rol, db: 'admin' };
}

function usuario(nombre, contrasena, roles) {
  if (!contrasena) throw new Error(`Falta la contraseña del usuario ${nombre}`);
  if (admin.getUser(nombre)) admin.updateUser(nombre, { pwd: contrasena, roles });
  else admin.createUser({ user: nombre, pwd: contrasena, roles });
  print(`usuario ${nombre} listo`);
}

const lectura = (base) => ({ role: 'readWrite', db: base });
const inspeccion = [env.INSPECTION_DB_NAME, env.GEOLAB_DB_NAME];

usuario('ms3', env.MONGO_MS3_PASSWORD, [...inspeccion.map(lectura), rolCollMod('aedexCollModMs3', inspeccion)]);
usuario('ms4', env.MONGO_MS4_PASSWORD, [lectura(env.NOTIFICATION_DB_NAME)]);
usuario('ms5', env.MONGO_MS5_PASSWORD, [lectura(env.EPI_DB_NAME)]);
usuario('ms6', env.MONGO_MS6_PASSWORD, [lectura(env.DATOS_DB_NAME), rolCollMod('aedexCollModMs6', [env.DATOS_DB_NAME])]);
usuario('ms7', env.MONGO_MS7_PASSWORD, [lectura(env.ML_DB_NAME)]);
usuario('respaldo', env.MONGO_RESPALDO_PASSWORD, [
  { role: 'backup', db: 'admin' },
  { role: 'restore', db: 'admin' },
]);
