// Inicia el replica set rs0 una sola vez. Los nombres mongo1..3 y sus puertos
// deben coincidir con docker-compose.yml.
try {
  rs.initiate({
    _id: "rs0",
    members: [
      { _id: 0, host: "mongo1:27018", priority: 2 },
      { _id: 1, host: "mongo2:27019" },
      { _id: 2, host: "mongo3:27020" }
    ]
  });
  print("Replica set rs0 iniciado");
} catch (e) {
  if (e.codeName !== "AlreadyInitialized") throw e;
  print("Replica set rs0 ya estaba iniciado");
}
