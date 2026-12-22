# GeoRuta

Aplicación web de mapas parecida a Google Maps.

Demo: https://georuta-web-1797967986.s3.us-east-2.amazonaws.com/index.html

## Qué hace

- Mapa con zoom y desplazamiento, con capas de calles, relieve y satélite
- Buscar lugares o direcciones (también acepta coordenadas, por ejemplo `-16.5, -68.15`)
- Ver latitud y longitud del cursor en la barra de abajo
- Guardar marcadores haciendo clic en el mapa
- Mostrar mi ubicación (primero pregunta y después pide permiso al navegador)
- Trazar una ruta entre dos puntos en auto, bici o a pie

## Tecnologías

- HTML, CSS y JavaScript
- Leaflet 1.9.4 para el mapa
- OpenStreetMap para los datos del mapa (teselas de OpenStreetMap France)
- Nominatim para la búsqueda de direcciones
- OSRM para las rutas

No hace falta ninguna clave API.

## Cómo ejecutarlo

La ubicación solo funciona en `localhost` o con `https`, así que hay que abrirlo con un servidor local:

```
cd georuta
python -m http.server 8000
```

Luego abrir http://localhost:8000

## Archivos

```
index.html       estructura de la página
css/styles.css   estilos
js/app.js        lógica del mapa, búsqueda, marcadores, ubicación y rutas
```

## Licencias

Mapa © colaboradores de OpenStreetMap (ODbL), teselas de OpenStreetMap France. Calles y satélite de Esri. Relieve de OpenTopoMap (CC-BY-SA). Leaflet tiene licencia BSD-2.
