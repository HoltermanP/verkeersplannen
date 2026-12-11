// MapLibre 6 laadt zijn worker relatief aan de eigen module; na bundelen moet de URL expliciet worden gezet.
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

setWorkerUrl(workerUrl);
