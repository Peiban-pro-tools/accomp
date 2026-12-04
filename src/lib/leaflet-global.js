// Leaflet.markercluster s'accroche à la variable globale L : on la déclare avant de l'importer.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

window.L = L;
export default L;
