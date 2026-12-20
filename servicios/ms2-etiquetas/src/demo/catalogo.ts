// Lugares públicos (parques, plazas y cruces de calles) tomados de OpenStreetMap el 19/12/2026.
// © Colaboradores de OpenStreetMap, ODbL: https://www.openstreetmap.org/copyright
// Las zonas NO son límites oficiales: en Machala son los barrios de la geobase simulada y en el resto,
// rectángulos alrededor de la cabecera cantonal. Ningún punto es una vivienda.

/** Marca de todo lo que siembra este catálogo; el borrado selectivo filtra por ella. */
export const LOTE = 'datos-demo';

export interface ZonaDemo {
  id: string;
  canton: string;
  nombre: string;
  /** [longitud, latitud], cerrado. */
  anillo: [number, number][];
  puntos: { osm: string; lugar: string; coordenadas: [number, number] }[];
}

export const CATALOGO: ZonaDemo[] = [
  {
    id: 'sim-machala-centro',
    canton: 'Machala',
    nombre: 'Centro (simulado)',
    anillo: [[-79.964, -3.2645], [-79.953, -3.265], [-79.9515, -3.258], [-79.9525, -3.252], [-79.9635, -3.2515], [-79.9655, -3.258], [-79.964, -3.2645]],
    puntos: [
      { osm: 'way/60516061', lugar: 'Parque Juan Montalvo', coordenadas: [-79.959487, -3.258855] },
      { osm: 'way/318847019', lugar: 'Paseo Cultural "Diego Minuche Garrido"', coordenadas: [-79.958138, -3.260038] },
      { osm: 'way/571449222', lugar: 'Plaza Kléber Franco Cruz', coordenadas: [-79.959569, -3.256432] },
      { osm: 'way/60678529', lugar: 'Parque Tanque Rojo', coordenadas: [-79.957298, -3.262748] },
      { osm: 'way/319289352', lugar: 'Parque Colón', coordenadas: [-79.954106, -3.260571] },
      { osm: 'way/60251444', lugar: 'Parque de los Héroes', coordenadas: [-79.962822, -3.255889] },
    ],
  },
  {
    id: 'sim-machala-la-providencia',
    canton: 'Machala',
    nombre: 'La Providencia (simulado)',
    anillo: [[-79.965, -3.2495], [-79.952, -3.25], [-79.9505, -3.244], [-79.956, -3.2395], [-79.9645, -3.2405], [-79.965, -3.2495]],
    puntos: [
      { osm: 'way/60684608', lugar: 'Parque Centenario', coordenadas: [-79.952967, -3.248897] },
      { osm: 'node/2855533209', lugar: 'Esquina de Jose Jurado y callejón sin nombre', coordenadas: [-79.957845, -3.244786] },
      { osm: 'node/2855532512', lugar: 'Esquina de Callejón 10NO y Jose Jurado', coordenadas: [-79.956733, -3.24535] },
      { osm: 'node/757449884', lugar: 'Esquina de Avenida Circunvalación Norte y Dr. José Cabrera Gallardo', coordenadas: [-79.958993, -3.245383] },
      { osm: 'node/4932704834', lugar: 'Esquina de Callejón 10NO y mira cielos', coordenadas: [-79.955527, -3.245515] },
    ],
  },
  {
    id: 'sim-machala-las-brisas',
    canton: 'Machala',
    nombre: 'Las Brisas (simulado)',
    anillo: [[-79.9495, -3.2645], [-79.9385, -3.264], [-79.937, -3.256], [-79.94, -3.2495], [-79.949, -3.2505], [-79.95, -3.258], [-79.9495, -3.2645]],
    puntos: [
      { osm: 'way/334264554', lugar: 'Parque Machala Occidental', coordenadas: [-79.944658, -3.260053] },
      { osm: 'node/981878122', lugar: 'Esquina de Las Naranjas y Los Almendros', coordenadas: [-79.943196, -3.256622] },
      { osm: 'node/760720620', lugar: 'Esquina de Avenida 10 de Agosto y Avenida Carlos Verdaguer Coello', coordenadas: [-79.944955, -3.256465] },
      { osm: 'node/4932704871', lugar: 'Esquina de Avenida Carlos Verdaguer Coello y Enrique Reinoso Esquivel', coordenadas: [-79.9433, -3.258127] },
      { osm: 'node/981861272', lugar: 'Esquina de Avenida 10 de Agosto y Los Almendros', coordenadas: [-79.944262, -3.255659] },
    ],
  },
  {
    id: 'sim-machala-el-bosque',
    canton: 'Machala',
    nombre: 'El Bosque (simulado)',
    anillo: [[-79.966, -3.2775], [-79.952, -3.2785], [-79.95, -3.2715], [-79.9525, -3.2665], [-79.9645, -3.267], [-79.9675, -3.272], [-79.966, -3.2775]],
    puntos: [
      { osm: 'way/1242648159', lugar: 'Parque sin nombre', coordenadas: [-79.960726, -3.27267] },
      { osm: 'way/837277263', lugar: 'Areas verde de la ciudadela Roldós', coordenadas: [-79.962418, -3.272441] },
      { osm: 'way/583566377', lugar: 'Parque de la Madre', coordenadas: [-79.962483, -3.273343] },
      { osm: 'way/584369185', lugar: 'Parque Ecológico de Machala', coordenadas: [-79.961614, -3.269154] },
      { osm: 'way/584367975', lugar: 'Parque central de la Ciudadela Roldos', coordenadas: [-79.963553, -3.272828] },
    ],
  },
  {
    id: 'sim-machala-puerto-bolivar',
    canton: 'Machala',
    nombre: 'Puerto Bolívar (simulado)',
    anillo: [[-80.004, -3.271], [-79.9915, -3.272], [-79.9895, -3.263], [-79.993, -3.2565], [-80.0025, -3.2575], [-80.004, -3.271]],
    puntos: [
      { osm: 'way/260366471', lugar: 'parque de la madre', coordenadas: [-79.99978, -3.265888] },
      { osm: 'way/260366479', lugar: 'Parque sin nombre', coordenadas: [-80.000899, -3.270253] },
      { osm: 'node/981874072', lugar: 'Esquina de Avenida 4ta Norte y Calle Junín', coordenadas: [-79.996025, -3.264144] },
      { osm: 'node/981876885', lugar: 'Esquina de Avenida 4ta Norte y Pichincha', coordenadas: [-79.996895, -3.263831] },
    ],
  },
  {
    id: 'sim-huaquillas-este',
    canton: 'Huaquillas',
    nombre: 'Huaquillas Este (simulado)',
    anillo: [[-80.225046, -3.483716], [-80.213046, -3.483716], [-80.213046, -3.465716], [-80.225046, -3.465716], [-80.225046, -3.483716]],
    puntos: [
      { osm: 'node/4060989235', lugar: 'Parque sin nombre', coordenadas: [-80.220902, -3.475839] },
      { osm: 'way/569019103', lugar: 'Parque sin nombre', coordenadas: [-80.22074, -3.483168] },
      { osm: 'way/404799971', lugar: 'Parque Unión Lojana', coordenadas: [-80.218841, -3.483391] },
      { osm: 'node/1168238484', lugar: 'Esquina de Bernardo Valdiviezo y Tarqui', coordenadas: [-80.219262, -3.474836] },
      { osm: 'node/1168238913', lugar: 'Esquina de Bernardo Valdiviezo y Los Shiris', coordenadas: [-80.218302, -3.475031] },
    ],
  },
  {
    id: 'sim-huaquillas-oeste',
    canton: 'Huaquillas',
    nombre: 'Huaquillas Oeste (simulado)',
    anillo: [[-80.238046, -3.483716], [-80.226046, -3.483716], [-80.226046, -3.465716], [-80.238046, -3.465716], [-80.238046, -3.483716]],
    puntos: [
      { osm: 'way/384204487', lugar: 'Parque sin nombre', coordenadas: [-80.23123, -3.473974] },
      { osm: 'node/8936827587', lugar: 'Parque sin nombre', coordenadas: [-80.233699, -3.470754] },
      { osm: 'way/966032520', lugar: 'Parque Ciudadela Ecuador', coordenadas: [-80.227774, -3.482712] },
      { osm: 'way/960180345', lugar: 'Miraflores', coordenadas: [-80.236042, -3.483339] },
      { osm: 'node/14138242100', lugar: 'PARQUE 24 DE MAYO', coordenadas: [-80.23756, -3.482983] },
    ],
  },
  {
    id: 'sim-santa-rosa-norte',
    canton: 'Santa Rosa',
    nombre: 'Santa Rosa Norte (simulado)',
    anillo: [[-79.969197, -3.449823], [-79.951197, -3.449823], [-79.951197, -3.437823], [-79.969197, -3.437823], [-79.969197, -3.449823]],
    puntos: [
      { osm: 'way/81252109', lugar: 'Parque Bolivar', coordenadas: [-79.959425, -3.445793] },
      { osm: 'way/589465565', lugar: 'Parque sin nombre', coordenadas: [-79.960729, -3.448205] },
      { osm: 'node/735102703', lugar: 'Esquina de Avenida Guayas y Avenida Javier Soto', coordenadas: [-79.960262, -3.443551] },
      { osm: 'node/735101179', lugar: 'Esquina de Avenida Javier Soto y Joaquin de Olmedo', coordenadas: [-79.961118, -3.443752] },
      { osm: 'node/740899808', lugar: 'Esquina de 30 de Agosto y Avenida Guayas', coordenadas: [-79.959882, -3.444838] },
    ],
  },
  {
    id: 'sim-santa-rosa-sur',
    canton: 'Santa Rosa',
    nombre: 'Santa Rosa Sur (simulado)',
    anillo: [[-79.969197, -3.462823], [-79.951197, -3.462823], [-79.951197, -3.450823], [-79.969197, -3.450823], [-79.969197, -3.462823]],
    puntos: [
      { osm: 'way/1552741878', lugar: 'Parque sin nombre', coordenadas: [-79.959523, -3.45642] },
      { osm: 'node/9077950645', lugar: 'Esquina de Antonio Jose De Sucre y Av Joffre Lima', coordenadas: [-79.959513, -3.457279] },
      { osm: 'node/735090209', lugar: 'Esquina de Arcelia Guzman y Simon Bolivar', coordenadas: [-79.960609, -3.456004] },
      { osm: 'node/735135356', lugar: 'Esquina de Guillermina Unda y Victor Ollague', coordenadas: [-79.961386, -3.456507] },
      { osm: 'node/14127568090', lugar: 'Esquina de Los Laureles y Victor Ollague', coordenadas: [-79.961561, -3.457589] },
    ],
  },
  {
    id: 'sim-pasaje-norte',
    canton: 'Pasaje',
    nombre: 'Pasaje Norte (simulado)',
    anillo: [[-79.816547, -3.32714], [-79.798547, -3.32714], [-79.798547, -3.31514], [-79.816547, -3.31514], [-79.816547, -3.32714]],
    puntos: [
      { osm: 'way/494907032', lugar: 'Parque Sindicato de Choferes N° 2', coordenadas: [-79.810855, -3.322532] },
      { osm: 'way/494917043', lugar: 'Parque de La Madre', coordenadas: [-79.81191, -3.326179] },
      { osm: 'way/494907215', lugar: 'Parque Ciudadela del Maestro', coordenadas: [-79.813736, -3.325475] },
      { osm: 'way/625776132', lugar: 'Pileta la Adolfina', coordenadas: [-79.814134, -3.326821] },
      { osm: 'node/1291703644', lugar: 'Esquina de Olmedo y Rodrigo Ugarte', coordenadas: [-79.807982, -3.32157] },
    ],
  },
  {
    id: 'sim-pasaje-sur',
    canton: 'Pasaje',
    nombre: 'Pasaje Sur (simulado)',
    anillo: [[-79.816547, -3.34014], [-79.798547, -3.34014], [-79.798547, -3.32814], [-79.816547, -3.32814], [-79.816547, -3.34014]],
    puntos: [
      { osm: 'way/494917212', lugar: 'Parque Lineal', coordenadas: [-79.807921, -3.331378] },
      { osm: 'way/494917135', lugar: 'Parque Lineal', coordenadas: [-79.806036, -3.330666] },
      { osm: 'way/494917187', lugar: 'Parque Lineal', coordenadas: [-79.811055, -3.331914] },
      { osm: 'way/494917091', lugar: 'La Plazoleta', coordenadas: [-79.806268, -3.329471] },
      { osm: 'way/494716185', lugar: 'Parque La Yadira', coordenadas: [-79.813141, -3.334699] },
    ],
  },
  {
    id: 'sim-el-guabo',
    canton: 'El Guabo',
    nombre: 'El Guabo Centro (simulado)',
    anillo: [[-79.841671, -3.253349], [-79.817671, -3.253349], [-79.817671, -3.229349], [-79.841671, -3.229349], [-79.841671, -3.253349]],
    puntos: [
      { osm: 'way/570253815', lugar: 'Parque de la madre', coordenadas: [-79.829226, -3.243433] },
      { osm: 'node/7172747127', lugar: 'Coliceo de Deportes "Guillermo Serrano Aguilar"', coordenadas: [-79.832605, -3.239038] },
      { osm: 'way/489122255', lugar: 'Parque Central', coordenadas: [-79.83207, -3.245225] },
      { osm: 'node/2851711501', lugar: 'Parque del Niño', coordenadas: [-79.834328, -3.245509] },
      { osm: 'node/2967754045', lugar: 'Parque del Niño', coordenadas: [-79.836257, -3.246455] },
      { osm: 'node/1183511275', lugar: 'Esquina de Calle A y Florentino Saenz', coordenadas: [-79.829469, -3.241176] },
    ],
  },
  {
    id: 'sim-arenillas',
    canton: 'Arenillas',
    nombre: 'Arenillas Centro (simulado)',
    anillo: [[-80.078718, -3.566711], [-80.060718, -3.566711], [-80.060718, -3.548711], [-80.078718, -3.548711], [-80.078718, -3.566711]],
    puntos: [
      { osm: 'way/387827102', lugar: 'Parque Ciudadela América', coordenadas: [-80.071722, -3.556371] },
      { osm: 'node/14138297824', lugar: 'BOSQUE', coordenadas: [-80.067029, -3.560789] },
      { osm: 'way/126706573', lugar: 'Área Recreacional', coordenadas: [-80.072781, -3.561993] },
      { osm: 'way/388095549', lugar: 'Parque Barrio San Vicente', coordenadas: [-80.063373, -3.559848] },
      { osm: 'way/387822469', lugar: 'Parque de la Madre', coordenadas: [-80.063581, -3.554984] },
      { osm: 'node/14138297823', lugar: 'BOSQUE', coordenadas: [-80.066584, -3.563849] },
    ],
  },
  {
    id: 'sim-pinas',
    canton: 'Piñas',
    nombre: 'Piñas Centro (simulado)',
    anillo: [[-79.689525, -3.687525], [-79.675525, -3.687525], [-79.675525, -3.673525], [-79.689525, -3.673525], [-79.689525, -3.687525]],
    puntos: [
      { osm: 'way/1228345035', lugar: 'Parque', coordenadas: [-79.682566, -3.680475] },
      { osm: 'way/59425712', lugar: 'Parque', coordenadas: [-79.683443, -3.682809] },
      { osm: 'node/2154620711', lugar: 'Parque infantil', coordenadas: [-79.678513, -3.682593] },
      { osm: 'node/736901469', lugar: 'Esquina de González Suárez y Juan José Loayza', coordenadas: [-79.682952, -3.681215] },
    ],
  },
  {
    id: 'sim-portovelo',
    canton: 'Portovelo',
    nombre: 'Portovelo Centro (simulado)',
    anillo: [[-79.624204, -3.722227], [-79.610204, -3.722227], [-79.610204, -3.708227], [-79.624204, -3.708227], [-79.624204, -3.722227]],
    puntos: [
      { osm: 'way/441795917', lugar: 'Parque sin nombre', coordenadas: [-79.617687, -3.714631] },
      { osm: 'way/441788707', lugar: 'Parque del Consuelo', coordenadas: [-79.616602, -3.714001] },
      { osm: 'way/603760965', lugar: 'Parque sin nombre', coordenadas: [-79.617651, -3.71683] },
      { osm: 'way/439255378', lugar: 'Parque Central', coordenadas: [-79.618887, -3.716009] },
    ],
  },
  {
    id: 'sim-zaruma',
    canton: 'Zaruma',
    nombre: 'Zaruma Centro (simulado)',
    anillo: [[-79.617422, -3.699969], [-79.603422, -3.699969], [-79.603422, -3.685969], [-79.617422, -3.685969], [-79.617422, -3.699969]],
    puntos: [
      { osm: 'way/326301548', lugar: 'Plaza de la Independencia (Plaza Mayor)', coordenadas: [-79.610435, -3.692916] },
      { osm: 'node/746515043', lugar: 'Esquina de Colon y Ernesto Castro', coordenadas: [-79.61001, -3.692202] },
      { osm: 'node/2034885109', lugar: 'Esquina de 8 de Marzo y Rocafuerte', coordenadas: [-79.610566, -3.693955] },
      { osm: 'node/747613552', lugar: 'Esquina de M Samaniego y San Francisco', coordenadas: [-79.611104, -3.691857] },
    ],
  },
  {
    id: 'sim-balsas',
    canton: 'Balsas',
    nombre: 'Balsas Centro (simulado)',
    anillo: [[-79.82965, -3.767297], [-79.81765, -3.767297], [-79.81765, -3.755297], [-79.82965, -3.755297], [-79.82965, -3.767297]],
    puntos: [
      { osm: 'way/83499629', lugar: 'Parque Central', coordenadas: [-79.824289, -3.761445] },
      { osm: 'way/452865776', lugar: 'Parque "Che"', coordenadas: [-79.822142, -3.7609] },
    ],
  },
  {
    id: 'sim-marcabeli',
    canton: 'Marcabelí',
    nombre: 'Marcabelí Centro (simulado)',
    anillo: [[-79.917366, -3.790455], [-79.905366, -3.790455], [-79.905366, -3.778455], [-79.917366, -3.778455], [-79.917366, -3.790455]],
    puntos: [
      { osm: 'way/334764061', lugar: 'Parque Central', coordenadas: [-79.911351, -3.78446] },
      { osm: 'way/786216609', lugar: 'Parque de la Madre', coordenadas: [-79.912017, -3.786628] },
    ],
  },
];
