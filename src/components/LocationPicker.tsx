import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

import '../lib/leafletIcons';

function LocationMarker({ position, setPosition }: { position: [number, number] | null, setPosition: (p: [number, number]) => void }) {
  useMapEvents({
    click(e) {
      setPosition([e.latlng.lat, e.latlng.lng]);
    },
  });

  return position === null ? null : (
    <Marker position={position}></Marker>
  );
}

export default function LocationPicker({ 
  value, 
  onChange 
}: { 
  value: {lat: number, lng: number} | null, 
  onChange: (val: {lat: number, lng: number}) => void 
}) {
  const defaultCenter: [number, number] = [35.6892, 51.3890];
  // No marker until a point is chosen, so an unset location does not look like Tehran.
  const position: [number, number] | null = value ? [value.lat, value.lng] : null;

  return (
    <div className="w-full h-48 rounded-xl overflow-hidden shadow-sm border border-white/20 relative z-0">
      <MapContainer 
        center={position ?? defaultCenter} 
        zoom={12} 
        className="w-full h-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
        />
        <LocationMarker position={position} setPosition={(p) => onChange({lat: p[0], lng: p[1]})} />
      </MapContainer>
    </div>
  );
}
